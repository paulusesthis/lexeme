from __future__ import annotations

import asyncio
import hashlib
import itertools
import json
import logging
import math
import struct
import time
from contextlib import asynccontextmanager, contextmanager
from contextvars import ContextVar
from functools import lru_cache
from typing import Any, AsyncIterator, Awaitable, Callable, Iterator, Literal, NamedTuple, Optional
from urllib.parse import urlsplit

import websockets

from . import keystore
from .amm import move_limit_price, stake_limit_price, unstake_limit_price
from .config import (
    BLOCK_SECONDS,
    DEFAULT_VALIDATOR_TAKE,
    DUST_TAO,
    DEFAULT_WALLET_NAME,
    ENDPOINTS,
    HISTORY_ENDPOINTS,
    NetworkId,
    mainnet_enabled,
    public_demo,
)
from .errors import (
    ChainUnavailable,
    InvalidOrder,
    LexemeError,
    MainnetLocked,
    SlippageExceeded,
    WalletError,
    WalletSwitched,
)
from .models import LocalWalletInfo, NetworkStatus, StakeHolding, SubnetPool, Validator, WalletState

log = logging.getLogger("lexeme")

RAO = 1_000_000_000
BLOCKS_PER_DAY = 86400 // BLOCK_SECONDS
MARKET_STATS_TTL = 1800.0
MARKET_STATS_RETRY = 30.0
MARKET_STATS_MAX_AGE = 7200.0
MAX_SHOWN_APY = 10_000.0
SUBNETS_TTL = 600.0
MIN_POOL_TAO = 1
MAX_REPLY_BYTES = 16 * 1024 * 1024
KEYS_PER_READ = 5000
# How much of a bulk read is asked for at the same time. Most of the wait is for the node to answer.
KEY_STRETCHES = 16
READS_AT_ONCE = 4
MAX_NAME_LENGTH = 32
MAX_URL_LENGTH = 500
VALIDATORS_TTL = 600.0
MIN_VALIDATOR_SHARE_PCT = 1.0
# How far back validator returns are measured, and how long to wait for that before using the latest payout.
HISTORY_DAYS = 7
HISTORY_TIMEOUT = 12.0
SANDBOX_START_TAO = 500.0

# Whose sandbox the current request or daemon tick is for. Only set on the hosted demo.
_sandbox_owner: ContextVar[str] = ContextVar("sandbox_owner", default="sandbox")
MAINNET_LOCKED_MESSAGE = (
    "Finney Mainnet is dry-run only. Set LEXEME_ALLOW_MAINNET=1 to allow live mainnet orders."
)

# Sample prices shown while the RPC is unreachable. Always marked source="fallback"; nothing may trade on them.
FALLBACK_POOLS: list[dict[str, Any]] = [
    {"netuid": 1, "alphaPrice": 0.0187, "liquidityTao": 1146.0},
    {"netuid": 8, "alphaPrice": 0.0412, "liquidityTao": 1480.0},
    {"netuid": 18, "alphaPrice": 0.0093, "liquidityTao": 612.0},
    {"netuid": 19, "alphaPrice": 0.0148, "liquidityTao": 985.0},
    {"netuid": 64, "alphaPrice": 0.1124, "liquidityTao": 2940.0},
    {"netuid": 3, "alphaPrice": 0.0296, "liquidityTao": 874.0},
    {"netuid": 4, "alphaPrice": 0.0684, "liquidityTao": 1920.0},
    {"netuid": 51, "alphaPrice": 0.0531, "liquidityTao": 1735.0},
    {"netuid": 56, "alphaPrice": 0.0327, "liquidityTao": 1310.0},
    {"netuid": 62, "alphaPrice": 0.0458, "liquidityTao": 1065.0},
]

# ---------- Pure-Python Substrate Twox128 + Blake2b128Concat ----------

_PRIME1 = 11400714785074694791
_PRIME2 = 14029467366897019727
_PRIME3 = 1609587929392839161
_PRIME4 = 9650029242287828579
_PRIME5 = 2870177450012600261
_MASK64 = (1 << 64) - 1


def _rotl64(x: int, r: int) -> int:
    return ((x << r) | (x >> (64 - r))) & _MASK64


def _xxhash64(data: bytes, seed: int = 0) -> int:
    length = len(data)
    p = 0
    if length >= 32:
        v1 = (seed + _PRIME1 + _PRIME2) & _MASK64
        v2 = (seed + _PRIME2) & _MASK64
        v3 = seed & _MASK64
        v4 = (seed - _PRIME1) & _MASK64
        while p <= length - 32:
            for idx, v in enumerate((v1, v2, v3, v4)):
                k = struct.unpack_from("<Q", data, p + idx * 8)[0]
                v = (v + k * _PRIME2) & _MASK64
                v = _rotl64(v, 31)
                v = (v * _PRIME1) & _MASK64
                if idx == 0:
                    v1 = v
                elif idx == 1:
                    v2 = v
                elif idx == 2:
                    v3 = v
                else:
                    v4 = v
            p += 32
        h64 = (_rotl64(v1, 1) + _rotl64(v2, 7) + _rotl64(v3, 12) + _rotl64(v4, 18)) & _MASK64
        for v in (v1, v2, v3, v4):
            v = (v * _PRIME2) & _MASK64
            v = _rotl64(v, 31)
            v = (v * _PRIME1) & _MASK64
            h64 ^= v
            h64 = (h64 * _PRIME1 + _PRIME4) & _MASK64
    else:
        h64 = (seed + _PRIME5) & _MASK64

    h64 = (h64 + length) & _MASK64
    while p <= length - 8:
        k1 = struct.unpack_from("<Q", data, p)[0]
        k1 = (k1 * _PRIME2) & _MASK64
        k1 = _rotl64(k1, 31)
        k1 = (k1 * _PRIME1) & _MASK64
        h64 ^= k1
        h64 = (_rotl64(h64, 27) * _PRIME1 + _PRIME4) & _MASK64
        p += 8
    while p <= length - 4:
        k1 = struct.unpack_from("<I", data, p)[0]
        h64 ^= (k1 * _PRIME1) & _MASK64
        h64 = (_rotl64(h64, 23) * _PRIME2 + _PRIME3) & _MASK64
        p += 4
    while p < length:
        h64 ^= (data[p] * _PRIME5) & _MASK64
        h64 = (_rotl64(h64, 11) * _PRIME1) & _MASK64
        p += 1

    h64 ^= h64 >> 33
    h64 = (h64 * _PRIME2) & _MASK64
    h64 ^= h64 >> 29
    h64 = (h64 * _PRIME3) & _MASK64
    h64 ^= h64 >> 32
    return h64


@lru_cache(maxsize=None)  # Only ever a few dozen storage names, but asked for hundreds of thousands of times
def twox128(text: str) -> bytes:
    raw = text.encode("utf-8")
    return struct.pack("<QQ", _xxhash64(raw, 0), _xxhash64(raw, 1))


def storage_key_u16_identity(pallet: str, item: str, netuid: int) -> str:
    """SubtensorModule maps netuid (u16) with Identity hasher for SubnetTAO / SubnetAlphaIn."""
    key_bytes = struct.pack("<H", netuid)
    full = twox128(pallet) + twox128(item) + key_bytes
    return "0x" + full.hex()


def storage_key_u16_blake2_concat(pallet: str, item: str, netuid: int) -> str:
    key_bytes = struct.pack("<H", netuid)
    h = hashlib.blake2b(key_bytes, digest_size=16).digest()
    full = twox128(pallet) + twox128(item) + h + key_bytes
    return "0x" + full.hex()


def storage_prefix(item: str) -> str:
    return "0x" + (twox128("SubtensorModule") + twox128(item)).hex()


def reserve_keys(netuid: int) -> tuple[str, str]:
    return (
        storage_key_u16_identity("SubtensorModule", "SubnetTAO", netuid),
        storage_key_u16_identity("SubtensorModule", "SubnetAlphaIn", netuid),
    )


def netuid_from_hex(two_bytes: str) -> int:
    return int.from_bytes(bytes.fromhex(two_bytes), "little")


async def paged_keys(
    call: Callable[[str, list[Any]], Awaitable[Any]], prefix: str, block_hash: Optional[str] = None
) -> list[str]:
    """Every key under a prefix, now or at an earlier block. Nodes return at most 1000 at a time."""
    at = [block_hash] if block_hash else []
    keys: list[str] = []
    while True:
        page = await call("state_getKeysPaged", [prefix, 1000, keys[-1] if keys else None, *at])
        keys += page
        if len(page) < 1000:
            return keys


async def paged_keys_at_once(call: Callable[[str, list[Any]], Awaitable[Any]], prefix: str) -> list[str]:
    """`paged_keys` for tens of thousands of keys. They come in order, so it reads several stretches side by side."""
    size = 256 // KEY_STRETCHES
    cut = slice(len(prefix), len(prefix) + 2)  # The first byte after the prefix says which stretch a key is in

    async def stretch(first: int) -> list[str]:
        keys: list[str] = []
        while True:
            after = keys[-1] if keys else f"{prefix}{first:02x}"
            page = await call("state_getKeysPaged", [prefix, 1000, after])
            keys += [key for key in page if int(key[cut], 16) < first + size]
            if len(page) < 1000 or keys[-1:] != page[-1:]:
                return keys

    return [key for keys in await asyncio.gather(*(stretch(i * size) for i in range(KEY_STRETCHES))) for key in keys]


async def read_values(
    call: Callable[[str, list[Any]], Awaitable[Any]], keys: list[str], block_hash: Optional[str] = None
) -> dict[str, Optional[str]]:
    """Any number of stored values, now or at an earlier block."""
    at = [block_hash] if block_hash else []
    values: dict[str, Optional[str]] = {}
    slots = asyncio.Semaphore(READS_AT_ONCE)

    async def read(some: list[str]) -> None:
        async with slots:
            values.update((await call("state_queryStorageAt", [some, *at]))[0]["changes"])

    await asyncio.gather(*(read(keys[i : i + KEYS_PER_READ]) for i in range(0, len(keys), KEYS_PER_READ)))
    return values


class SubnetIdentity(NamedTuple):
    """What a subnet's owner says about it on-chain, either of which may be empty, and whether it takes stake."""

    name: str = ""
    logo_url: str = ""
    open: bool = True


def decode_subnet_identity(hex_str: Optional[str]) -> SubnetIdentity:
    """SubnetIdentityV3 is eight strings: name, repo, contact, url, discord, description, logo_url, additional."""
    if not hex_str:
        return SubnetIdentity()
    raw = bytes.fromhex(hex_str[2:])
    fields, pos = [], 0
    while pos < len(raw) and len(fields) < 7:
        length, pos = _read_compact(raw, pos)
        fields.append(raw[pos : pos + length].decode("utf-8", "replace"))
        pos += length
    fields += [""] * (7 - len(fields))
    return SubnetIdentity(clean_name(fields[0]), clean_logo_url(fields[6]))


def clean_name(text: str) -> str:
    """
    Owners can write anything here, so drop control and invisible characters, which could
    disguise a name, and keep it to a sensible length.
    """
    return " ".join("".join(c if c.isprintable() else " " for c in text).split())[:MAX_NAME_LENGTH].strip()


def clean_logo_url(text: str) -> str:
    """
    The link if it is safe to hand to a browser, else ''. Owners choose it, so it must be a plain
    https address on the public internet: nothing that could reach into the viewer's own network.
    """
    url = text.strip()
    if len(url) > MAX_URL_LENGTH or any(not c.isprintable() or c in " \"'<>\\" for c in url):
        return ""
    try:
        parts = urlsplit(url)
        host, port = parts.hostname or "", parts.port
    except ValueError:
        return ""
    if parts.scheme != "https" or port not in (None, 443) or parts.username is not None:
        return ""
    # A public name has a dot and ends in letters, which also rules out localhost and bare IP addresses.
    ending = host.rpartition(".")[2]
    if "." not in host or not ending[:1].isalpha() or ending in ("local", "localhost", "internal", "lan", "home", "test"):
        return ""
    if host == "github.com" and "/blob/" in parts.path:
        # A link to GitHub's page about the file, not the file. Point at the image itself.
        return "https://raw.githubusercontent.com" + parts.path.replace("/blob/", "/", 1)
    return url


def decode_u64_le(hex_str: Optional[str]) -> Optional[int]:
    if not hex_str or not isinstance(hex_str, str) or not hex_str.startswith("0x"):
        return None
    raw = bytes.fromhex(hex_str[2:])
    if len(raw) < 8:
        return None
    return struct.unpack_from("<Q", raw, 0)[0]


def decode_uint_le(hex_str: Optional[str]) -> Optional[int]:
    return int.from_bytes(bytes.fromhex(hex_str[2:]), "little") if hex_str else None


class StakePosition(NamedTuple):
    """One coldkey's stake with one validator on one subnet."""

    hotkey: str  # 0x-prefixed public key
    netuid: int
    alpha_rao: int


def _read_compact(raw: bytes, pos: int) -> tuple[int, int]:
    mode = raw[pos] & 3
    if mode == 3:
        size = (raw[pos] >> 2) + 4
        return int.from_bytes(raw[pos + 1 : pos + 1 + size], "little"), pos + 1 + size
    size = 1 << mode
    return int.from_bytes(raw[pos : pos + size], "little") >> 2, pos + size


def decode_stake_info(hex_str: str) -> list[StakePosition]:
    """Decode StakeInfoRuntimeApi::get_stake_info_for_coldkey, a SCALE Vec<StakeInfo>."""
    raw = bytes.fromhex(hex_str[2:])
    count, pos = _read_compact(raw, 0)
    positions: list[StakePosition] = []
    for _ in range(count):
        hotkey = "0x" + raw[pos : pos + 32].hex()
        pos += 64  # hotkey, coldkey
        netuid, pos = _read_compact(raw, pos)
        stake, pos = _read_compact(raw, pos)
        for _ in range(4):  # locked, emission, tao_emission, drain
            _, pos = _read_compact(raw, pos)
        pos += 1  # is_registered
        if stake > 0:
            positions.append(StakePosition(hotkey, netuid, stake))
    if pos != len(raw):
        raise ValueError("Unexpected StakeInfo layout")
    return positions


def pick_unstake_position(positions: list[StakePosition], netuid: int, alpha_rao: int) -> tuple[str, int]:
    """
    Choose which validator to unstake from, and how much. Returns (hotkey, alpha_rao).
    A shortfall of up to 2% is taken as "sell all of it", because the TAO value of a
    position drifts with price between sizing the order and filling it.
    """
    held = sorted((p for p in positions if p.netuid == netuid), key=lambda p: p.alpha_rao)
    if not held:
        raise LexemeError(f"This wallet has no stake on SN{netuid}.")
    for position in held:
        if position.alpha_rao >= alpha_rao:
            return position.hotkey, alpha_rao
    largest = held[-1]
    if largest.alpha_rao >= alpha_rao * 0.98:
        return largest.hotkey, largest.alpha_rao
    raise LexemeError(f"No single validator position on SN{netuid} is large enough for this slice.")


def share_price(alpha_hex: Optional[str], shares_hex: Optional[str]) -> Optional[float]:
    """
    Alpha per share of a validator's stake (TotalHotkeyAlpha over TotalHotkeySharesV2). Staking and unstaking
    leave it alone and only payouts to stakers raise it, so its growth is exactly what a staker earned.
    """
    alpha, raw = decode_uint_le(alpha_hex), bytes.fromhex((shares_hex or "0x")[2:])
    if not alpha or len(raw) != 24:
        return None
    try:
        # A u128 mantissa and an i64 power of ten.
        shares = int.from_bytes(raw[:16], "little") * 10.0 ** int.from_bytes(raw[16:], "little", signed=True)
        return alpha / shares
    except (OverflowError, ZeroDivisionError):
        return None


def compound_pct(rate: float, periods: float) -> Optional[float]:
    """A year of compounding, in percent. None when one odd epoch makes the result meaningless."""
    try:
        pct = ((1.0 + rate) ** periods - 1.0) * 100.0
    except OverflowError:
        return None
    return round(pct, 1) if pct <= MAX_SHOWN_APY else None


def split_sale(positions: list[StakePosition], alpha_rao: int, slice_rao: int) -> list[tuple[str, int]]:
    """
    Divide a sale into slices of at most slice_rao, each from a single validator, because one
    transaction can only sell one validator's stake. Largest positions go first.
    """
    slices: list[tuple[str, int]] = []
    for position in sorted(positions, key=lambda p: -p.alpha_rao):
        take = min(position.alpha_rao, alpha_rao)
        if take <= 0:
            break
        # Tolerate rounding, so an even split does not gain a sliver of an extra slice.
        count = max(1, math.ceil(take / max(1, slice_rao) - 0.001))
        base, extra = divmod(take, count)
        slices += [(position.hotkey, base + (1 if i < extra else 0)) for i in range(count)]
        alpha_rao -= take
    return slices


def sale_size(held_rao: int, wanted_rao: int, netuid: int) -> int:
    """How much to sell when `wanted_rao` came from a TAO value, which drifts with the price."""
    if wanted_rao > held_rao * 1.02:
        raise InvalidOrder(f"You do not have that much staked on SN{netuid}.")
    # Close enough to everything means everything, rather than leaving a crumb behind.
    return held_rao if wanted_rao >= held_rao * 0.999 else wanted_rao


_B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def ss58_to_pubkey(ss58: str) -> Optional[bytes]:
    """Decode a Substrate SS58 address to its 32-byte AccountId."""
    try:
        num = 0
        for ch in ss58:
            num = num * 58 + _B58_ALPHABET.index(ch)
        raw = num.to_bytes((num.bit_length() + 7) // 8, "big")
        leading_zeros = len(ss58) - len(ss58.lstrip("1"))
        raw = b"\x00" * leading_zeros + raw
        if len(raw) < 35:
            return None
        prefix_len = 2 if raw[0] & 0x40 else 1
        pubkey = raw[prefix_len : prefix_len + 32]
        return pubkey if len(pubkey) == 32 else None
    except Exception:
        return None


def pubkey_to_ss58(pubkey: bytes) -> str:
    payload = b"\x2a" + pubkey  # 42, the prefix Bittensor addresses use
    payload += hashlib.blake2b(b"SS58PRE" + payload, digest_size=64).digest()[:2]
    number, text = int.from_bytes(payload, "big"), ""
    while number:
        number, rest = divmod(number, 58)
        text = _B58_ALPHABET[rest] + text
    return text


def share_keys(hashed_hotkey: str, netuid_hex: str) -> tuple[str, str, str]:
    """Where a validator's stake, its shares and the generation of its share pool are kept."""
    return tuple(  # type: ignore[return-value]
        storage_prefix(item) + hashed_hotkey + netuid_hex
        for item in ("TotalHotkeyAlpha", "TotalHotkeySharesV2", "AlphaSharePoolEpoch")
    )


class PastReturn(NamedTuple):
    rate: float  # What stakers earned over the whole period, as a fraction of their stake
    days: int
    days_paid: int


def weekly_return(snapshots: list[dict[str, Optional[str]]], keys: tuple[str, str, str]) -> Optional[PastReturn]:
    """What a validator's stakers earned, from daily snapshots with the newest first. None without a full day."""
    stake_key, shares_key, pool_key = keys
    prices: list[float] = []
    for at in snapshots:
        price = share_price(at.get(stake_key), at.get(shares_key))
        # Shares start over when a pool empties, so prices from before that cannot be compared.
        if not price or at.get(pool_key) != snapshots[0].get(pool_key):
            break
        prices.append(price)
    if len(prices) < 2:
        return None
    paid = sum(newer / older - 1.0 > 1e-9 for newer, older in zip(prices, prices[1:]))
    return PastReturn(max(0.0, prices[0] / prices[-1] - 1.0), len(prices) - 1, paid)


def recommend_validator(validators: list[Validator]) -> Optional[Validator]:
    """
    The best return after take, among validators holding a real share of the subnet's stake: the very top
    is usually someone tiny. Those with the longest record come first, so a good first day does not beat a
    good week. Near-ties go to whoever holds more stake.
    """
    earning = [v for v in validators if v.netApy and v.paying]
    pool = [v for v in earning if v.sharePct >= MIN_VALIDATOR_SHARE_PCT] or earning
    if not pool:
        return None
    longest = max(v.apyDays for v in pool)
    pool = [v for v in pool if v.apyDays == longest]
    best = max(v.netApy or 0.0 for v in pool)
    return max((v for v in pool if (v.netApy or 0.0) >= best * 0.99), key=lambda v: v.stakedAlpha)


def storage_key_system_account(pubkey: bytes) -> str:
    h = hashlib.blake2b(pubkey, digest_size=16).digest()
    full = twox128("System") + twox128("Account") + h + pubkey
    return "0x" + full.hex()


def decode_system_account_free_rao(hex_str: Optional[str]) -> Optional[int]:
    """Decode AccountInfo.data.free (u128 at byte offset 16) in RAO."""
    if not hex_str or not isinstance(hex_str, str) or not hex_str.startswith("0x"):
        return None
    raw = bytes.fromhex(hex_str[2:])
    if len(raw) < 32:
        return None
    # nonce(4) + consumers(4) + providers(4) + sufficients(4) = 16 bytes, then free(16 bytes u128 LE)
    return int.from_bytes(raw[16:32], "little")


def discover_local_wallets() -> list[LocalWalletInfo]:
    """Scan ~/.bittensor/wallets/*/coldkeypub.txt without touching any private key files."""
    found: list[LocalWalletInfo] = []
    if public_demo():
        return found
    wallets_root = keystore.wallets_root()
    if not wallets_root.exists():
        return found
    for entry in sorted(wallets_root.iterdir()):
        if not entry.is_dir():
            continue
        pub_file = entry / "coldkeypub.txt"
        if not pub_file.exists():
            continue
        try:
            data = json.loads(pub_file.read_text(encoding="utf-8"))
            addr = data.get("ss58Address")
            if isinstance(addr, str) and len(addr) >= 12:
                found.append(
                    LocalWalletInfo(
                        name=entry.name,
                        address=f"{addr[:4]}...{addr[-4:]}",
                        fullAddress=addr,
                        path=str(entry),
                    )
                )
        except Exception:
            continue
    return found


# ---------- Extrinsics ----------

FRIENDLY_CHAIN_ERRORS = {
    "SubtokenDisabled": "Staking is currently disabled on this subnet by its owner. Try another subnet.",
    "AmountTooLow": "Amount is below Bittensor's minimum stake or unstake limit.",
    "NotEnoughBalanceToStake": "Not enough free TAO in your wallet to cover this slice and network fee.",
    "NotEnoughStakeToWithdraw": "Not enough staked Alpha on this subnet to unstake that amount.",
    "NotEnoughStakeToSetWeights": "Insufficient stake on this subnet.",
    "SlippageTooHigh": "Pool price moved past your slippage limit before execution.",
    "InsufficientLiquidity": "Not enough liquidity in this subnet pool for this slice.",
    "HotKeyNotRegisteredInSubNet": "The selected validator hotkey is not registered on this subnet.",
    "TxRateLimitExceeded": "Too many transactions sent too quickly. Wait a block and resume.",
    "SubNetworkDoesNotExist": "This subnet does not exist on the selected network.",
    "CannotStakeToRoot": "Cannot stake to this subnet via dTAO pool.",
}


def chain_error(err: Any) -> LexemeError:
    if not isinstance(err, dict):
        return LexemeError(str(err or "Transaction was rejected by the network."))
    name = str(err.get("name", "ExtrinsicFailed"))
    if name in FRIENDLY_CHAIN_ERRORS:
        kind = SlippageExceeded if name == "SlippageTooHigh" else LexemeError
        return kind(FRIENDLY_CHAIN_ERRORS[name])
    docs = err.get("docs") or []
    return LexemeError(docs[0] if isinstance(docs, list) and docs else str(err))


UNCONFIRMED_MESSAGE = (
    "Lost contact with the network after sending this slice, so it may have gone through. "
    "Check your stake before resuming, or it could be traded twice."
)


def submission_error(exc: Exception) -> LexemeError:
    """Codes 1010-1019 mean the node refused the transaction outright. Anything else is uncertain."""
    detail = exc.args[0] if exc.args else None
    if isinstance(detail, dict) and 1010 <= int(detail.get("code", 0)) <= 1019:
        return LexemeError(f"The network refused this transaction: {detail.get('data') or detail.get('message')}")
    return LexemeError(UNCONFIRMED_MESSAGE)


LEFT_TO_SELL = "left to sell on SN"  # In both messages below, so a pause for this reason can be recognised


def short_of_stake(netuid: int, needed_tao: float, left_tao: float, moving: bool = False, elsewhere: bool = False) -> str:
    """Why a slice cannot sell what was planned. `elsewhere` is when other validators on the subnet still hold some."""
    where = f"SN{netuid}" + (" with the validator this slice sells from" if elsewhere else "")
    if left_tao < DUST_TAO:
        return f"There is nothing left to sell on {where}. You can abort this order."
    then = "make a new plan if you still want to move the rest" if moving else "unstake the rest if you still want to"
    return (
        f"This slice needs {needed_tao:.4g} TAO, but only {left_tao:.4g} TAO is left to sell on {where}. "
        f"Abort this order, then {then}."
    )


def sale_shortage(
    positions: list[StakePosition], netuid: int, sale: tuple[str, int], price: float, moving: bool = False
) -> Optional[str]:
    """What to say if the validator no longer holds what this sale planned, or None if it does."""
    hotkey, planned = sale
    held = sum(p.alpha_rao for p in positions if p.netuid == netuid and p.hotkey == hotkey)
    if held >= planned * 0.98:
        return None
    others = sum(p.alpha_rao for p in positions if p.netuid == netuid) - held
    worth = price / RAO
    return short_of_stake(netuid, planned * worth, held * worth, moving, elsewhere=others * worth >= DUST_TAO)


def sandbox_shortage(netuid: int, amount_tao: float, available: float, moving: bool = False) -> Optional[str]:
    # Amounts are kept to 4 decimals, so the last slice may be a hair over what is left.
    if amount_tao <= available + max(0.001, amount_tao * 0.02):
        return None
    return short_of_stake(netuid, amount_tao, available, moving)


def build_stake_call(
    *,
    direction: str,
    netuid: int,
    amount_tao: float,
    max_slippage_pct: float,
    alpha_price: float,
    positions: list[StakePosition],
    from_netuid: Optional[int],
    to_netuid: Optional[int],
    to_alpha_price: float,
    resolve_hotkey: Callable[[int], str],
    sale: Optional[tuple[str, int]] = None,
    price_limit: Optional[float] = None,
) -> tuple[str, dict[str, Any]]:
    """
    Build the price-limited call for one slice. allow_partial is off, so the chain either
    fills the whole slice inside the limit or rejects it; slice accounting stays exact.
    alpha_price is the price of the subnet being sold on an unstake or move.
    price_limit is the order's own limit, which the chain then enforces too. Moves do not have one.
    """
    if alpha_price <= 0 or (from_netuid is not None and to_alpha_price <= 0):
        raise ChainUnavailable("No live price for this subnet.")
    # Unstaking and moving are sized in Alpha, staking in TAO.
    alpha_rao = int(amount_tao / alpha_price * RAO)

    def seller(from_subnet: int) -> tuple[str, int]:
        if sale is None:  # Jobs saved before sales were planned per validator
            return pick_unstake_position(positions, from_subnet, alpha_rao)
        hotkey, planned = sale
        shortage = sale_shortage(positions, from_subnet, sale, alpha_price, moving=from_netuid is not None)
        if shortage:
            raise LexemeError(shortage)
        held = sum(p.alpha_rao for p in positions if p.netuid == from_subnet and p.hotkey == hotkey)
        return hotkey, min(held, planned)

    if from_netuid is not None and to_netuid is not None:
        origin, amount = seller(from_netuid)
        return "move_stake_limit", {
            "origin_hotkey": origin,
            "destination_hotkey": resolve_hotkey(to_netuid),
            "origin_netuid": from_netuid,
            "destination_netuid": to_netuid,
            "alpha_amount": amount,
            "limit_price": math.ceil(move_limit_price(alpha_price, to_alpha_price, max_slippage_pct) * RAO),
            "allow_partial": False,
        }
    if direction == "validator":
        # The same subnet on both sides, so no pool is involved and there is no price to limit.
        assert sale is not None
        held = sum(p.alpha_rao for p in positions if p.netuid == netuid and p.hotkey == sale[0])
        if held <= 0:
            raise LexemeError(f"Your stake on SN{netuid} is no longer with that validator.")
        return "move_stake", {
            "origin_hotkey": sale[0],
            "destination_hotkey": resolve_hotkey(netuid),
            "origin_netuid": netuid,
            "destination_netuid": netuid,
            "alpha_amount": held,  # All of it, with whatever it earned since the order was placed
        }
    if direction == "unstake":
        hotkey, amount = seller(netuid)
        return "remove_stake_limit", {
            "hotkey": hotkey,
            "netuid": netuid,
            "amount_unstaked": amount,
            "limit_price": math.ceil(max(unstake_limit_price(alpha_price, max_slippage_pct), price_limit or 0.0) * RAO),
            "allow_partial": False,
        }
    return "add_stake_limit", {
        "hotkey": resolve_hotkey(netuid),
        "netuid": netuid,
        "amount_staked": int(round(amount_tao * RAO)),
        "limit_price": math.floor(min(stake_limit_price(alpha_price, max_slippage_pct), price_limit or math.inf) * RAO),
        "allow_partial": False,
    }


# ---------- Live Subtensor Client ----------


class SubtensorClient:
    """
    Live Bittensor Subtensor client.
    - Uses direct Substrate WebSocket JSON-RPC for real-time Finney & Testnet block heights
      and live dTAO pool reserves (SubnetTAO, SubnetAlphaIn) with zero Rust build overhead.
    - Automatically integrates with the official `bittensor` SDK when installed for real
      non-custodial local wallet signing (add_stake_limit, remove_stake_limit, move_stake_limit, move_stake).
    """

    def __init__(self, storage: Optional[Any] = None) -> None:
        self._unlocked: dict[str, str] = {}  # Mnemonics by wallet name. Memory only, never saved.
        self._cache_stakes: dict[tuple[NetworkId, str], tuple[float, list[StakePosition]]] = {}
        self._cache_subnets: dict[NetworkId, tuple[float, dict[int, SubnetIdentity]]] = {}
        self._cache_stats: dict[NetworkId, tuple[float, dict[int, dict[str, float]]]] = {}
        self._stats_parts: dict[tuple[NetworkId, str], tuple[float, dict[int, dict[str, float]]]] = {}
        self._stats_tasks: dict[NetworkId, asyncio.Task[None]] = {}
        self._reads: dict[tuple[str, NetworkId], asyncio.Task[Any]] = {}
        self._cache_validators: dict[tuple[NetworkId, int], tuple[float, list[Validator]]] = {}
        self._validator_reads: dict[tuple[NetworkId, int], asyncio.Task[list[Validator]]] = {}
        self._storage = storage
        self._cache_pools: dict[NetworkId, tuple[float, list[SubnetPool]]] = {}
        self._cache_block: dict[NetworkId, tuple[float, int]] = {}
        self._cache_balance: dict[tuple[NetworkId, str], tuple[float, float]] = {}
        self._cache_hotkey: dict[tuple[NetworkId, int], str] = {}
        self._connected: dict[NetworkId, bool] = {"finney": False, "testnet": False}
        self._ws: dict[NetworkId, Any] = {}
        self._ws_locks: dict[NetworkId, asyncio.Lock] = {}
        self._ws_retry_after: dict[NetworkId, float] = {"finney": 0.0, "testnet": 0.0}
        self._rpc_id: int = 1
        self._sdk_available = self._check_sdk()
        self._wallet_mode: Literal["sandbox", "local"] = "sandbox"
        self._selected_wallet_name: str = DEFAULT_WALLET_NAME
        self._unsaved_sandboxes: dict[str, dict] = {}  # Used only when there is no storage
        self._load_active_wallet()

    def _load_active_wallet(self) -> None:
        # The demo is always the sandbox, even on a database where a local wallet was once selected.
        if not self._storage or public_demo():
            return
        active = self._storage.get_state("active_wallet")
        if active:
            mode = active.get("mode")
            if mode in ("sandbox", "local"):
                self._wallet_mode = mode
            if active.get("walletName"):
                self._selected_wallet_name = str(active["walletName"])

    @contextmanager
    def acting_for(self, sandbox_owner: str) -> Iterator[None]:
        """Use one visitor's sandbox, jobs and watchers for the duration of the block."""
        token = _sandbox_owner.set(sandbox_owner)
        try:
            yield
        finally:
            _sandbox_owner.reset(token)

    @staticmethod
    def _sandbox_state_key(network: NetworkId) -> str:
        # Play money is kept per network, as in a real wallet. "sandbox:<visitor>" -> "sandbox_wallet:<visitor>"
        name = "sandbox_wallet" if network == "testnet" else f"sandbox_wallet_{network}"
        return _sandbox_owner.get().replace("sandbox", name, 1)

    def _load_sandbox(self, network: NetworkId = "testnet") -> tuple[float, dict[int, float]]:
        """Free TAO and TAO staked per subnet. A visitor with nothing saved gets a fresh sandbox."""
        key = self._sandbox_state_key(network)
        saved = (self._storage.get_state(key) if self._storage else self._unsaved_sandboxes.get(key)) or {}
        staked = {int(k): float(v) for k, v in saved.get("stakedByNetuid", {}).items() if float(v) > 0}
        return float(saved.get("freeTao", SANDBOX_START_TAO)), staked

    def _sandbox_validators(self, network: NetworkId = "testnet") -> dict[int, dict[str, float]]:
        """
        The share of each subnet's sandbox stake that is with a known validator. Shares and not amounts,
        because a sale takes from all of them alike.
        """
        key = self._sandbox_state_key(network)
        saved = (self._storage.get_state(key) if self._storage else self._unsaved_sandboxes.get(key)) or {}
        return {int(n): dict(shares) for n, shares in saved.get("validators", {}).items()}

    def _save_sandbox(
        self,
        free: float,
        staked: dict[int, float],
        validators: Optional[dict[int, dict[str, float]]] = None,
        network: NetworkId = "testnet",
    ) -> None:
        """Leaves the validators as they were unless they are given."""
        if validators is None:
            validators = self._sandbox_validators(network)
        kept = {str(k): round(v, 4) for k, v in staked.items() if round(v, 4) > 0}
        state = {
            "freeTao": round(free, 4),
            "stakedByNetuid": kept,
            "validators": {str(n): shares for n, shares in validators.items() if shares and str(n) in kept},
        }
        key = self._sandbox_state_key(network)
        if self._storage:
            self._storage.set_state(key, state)
        else:
            self._unsaved_sandboxes[key] = state

    @staticmethod
    def _check_sdk() -> bool:
        try:
            import substrateinterface  # noqa: F401
            return True
        except Exception:
            pass
        try:
            import bittensor  # noqa: F401
            return True
        except Exception:
            return False

    @property
    def sdk_available(self) -> bool:
        return self._sdk_available

    @property
    def wallet_key(self) -> str:
        return _sandbox_owner.get() if self._wallet_mode == "sandbox" else f"local:{self._selected_wallet_name}"

    def _get_lock(self, network: NetworkId) -> asyncio.Lock:
        lock = self._ws_locks.get(network)
        if lock is None:
            lock = asyncio.Lock()
            self._ws_locks[network] = lock
        return lock

    async def _get_ws(self, network: NetworkId, timeout: float = 8.0) -> Any:
        ws = self._ws.get(network)
        if ws is not None:
            try:
                if getattr(ws, "state", None) is not None:
                    # websockets >= 13 uses State.OPEN (value 1)
                    if int(ws.state) == 1:
                        return ws
                elif not getattr(ws, "closed", True):
                    return ws
            except Exception:
                pass
            self._ws.pop(network, None)

        now = time.time()
        if now < self._ws_retry_after.get(network, 0.0):
            raise RuntimeError(f"RPC backoff active for {network}")

        url = ENDPOINTS[network]
        try:
            ws = await websockets.connect(
                url,
                open_timeout=timeout,
                close_timeout=2.0,
                ping_interval=20,
                ping_timeout=20,
                max_size=MAX_REPLY_BYTES,
            )
            self._ws[network] = ws
            self._ws_retry_after[network] = 0.0
            return ws
        except Exception as exc:
            # Back off 15s on 429 rate-limit or 5s on transient disconnect
            delay = 20.0 if "429" in str(exc) else 5.0
            self._ws_retry_after[network] = time.time() + delay
            raise

    async def _rpc_batch(self, network: NetworkId, calls: list[tuple[str, list[Any]]], timeout: float = 8.0) -> list[Any]:
        async with self._get_lock(network):
            base_id = self._rpc_id
            self._rpc_id += len(calls)
            payload = [
                {"jsonrpc": "2.0", "id": base_id + idx, "method": method, "params": params}
                for idx, (method, params) in enumerate(calls)
            ]
            for attempt in range(2):
                try:
                    ws = await self._get_ws(network, timeout=timeout)
                    await ws.send(json.dumps(payload))
                    raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
                    parsed = json.loads(raw)
                    if isinstance(parsed, list):
                        parsed.sort(key=lambda item: item.get("id") or 0)
                    else:
                        parsed = [parsed]
                    # A failed read must not look like an empty (zero) value.
                    failed = next((item["error"] for item in parsed if "error" in item), None)
                    if failed is not None or len(parsed) != len(calls):
                        raise RuntimeError(f"RPC error: {failed or 'incomplete response'}")
                    return [item.get("result") for item in parsed]
                except Exception:
                    old = self._ws.pop(network, None)
                    if old is not None:
                        try:
                            await old.close()
                        except Exception:
                            pass
                    if attempt == 1:
                        raise
            return []

    async def get_current_block(self, network: NetworkId = "testnet") -> int:
        now = time.time()
        cached = self._cache_block.get(network)
        if cached and now - cached[0] < 6.0:
            return cached[1]
        try:
            results = await self._rpc_batch(network, [("chain_getHeader", [])])
            header = results[0]
            if header and "number" in header:
                block = int(header["number"], 16)
                self._cache_block[network] = (now, block)
                self._connected[network] = True
                return block
        except Exception:
            self._connected[network] = False

        if cached:
            # Advance estimate smoothly if RPC temporarily dropped
            elapsed_blocks = int((now - cached[0]) / 12.0)
            return cached[1] + elapsed_blocks
        return 4812940

    async def get_live_block(self, network: NetworkId) -> int:
        """The current block, or an error if it would only be an estimate."""
        block = await self.get_current_block(network)
        if not self._connected.get(network, False):
            raise ChainUnavailable("Live block height is unavailable.")
        return block

    async def get_status(self, network: NetworkId = "testnet") -> NetworkStatus:
        block = await self.get_current_block(network)
        return NetworkStatus(
            network=network,
            endpoint=ENDPOINTS[network],
            connected=self._connected.get(network, False),
            currentBlock=block,
            sdkAvailable=self._sdk_available,
            mode="Live" if network == "testnet" or mainnet_enabled() else "Dry-Run",
        )

    async def get_live_pools(
        self, network: NetworkId, max_age: float = 15.0, only: Optional[set[int]] = None
    ) -> dict[int, SubnetPool]:
        """
        Pools open for staking, by netuid, read from the chain. Anything that trades must use this, not
        get_pools, which also lists locked subnets and falls back to sample prices.
        `only` names the pools needed, so a slice can re-check its price without reading them all.
        """
        cached = self._cache_pools.get(network)
        if only is not None and not (cached and time.time() - cached[0] < max_age):
            fresh = await self._fetch_live_pools_rpc(network, only)
            if fresh:
                self._connected[network] = True
                return {p.netuid: p for p in fresh if p.stakingOpen}
        pools = await self.get_pools(network, max_age=max_age)
        if any(p.source != "live" for p in pools):
            raise ChainUnavailable("Live pool prices are unavailable, so nothing can be traded right now.")
        return {p.netuid: p for p in pools if p.stakingOpen}

    def _read_once(self, name: str, network: NetworkId, read: Callable[[NetworkId], Awaitable[Any]]) -> asyncio.Task[Any]:
        """Start a read, or join the one already under way. A page asks for the same things several times at once."""
        task = self._reads.get((name, network))
        if task is None or task.done():
            task = self._reads[(name, network)] = asyncio.ensure_future(read(network))
        return task

    async def get_pools(self, network: NetworkId = "finney", max_age: float = 15.0) -> list[SubnetPool]:
        cached = self._cache_pools.get(network)
        if cached and time.time() - cached[0] < max_age:
            return self._with_market_stats(network, cached[1])
        # Shielded, because one caller giving up must not cancel the read for the others.
        pools = await asyncio.shield(self._read_once("pools", network, self._read_pools))
        return self._with_market_stats(network, pools)

    async def _read_pools(self, network: NetworkId) -> list[SubnetPool]:
        now = time.time()
        pools = await self._fetch_live_pools_rpc(network)
        if pools:
            self._cache_pools[network] = (now, pools)
            self._connected[network] = True
            return pools

        self._connected[network] = False
        fallback = [
            SubnetPool(
                netuid=p["netuid"],
                alphaPrice=p["alphaPrice"],
                liquidityTao=p["liquidityTao"],
                alphaReserve=round(p["liquidityTao"] / max(p["alphaPrice"], 1e-6), 2),
                source="fallback",
            )
            for p in FALLBACK_POOLS
        ]
        self._cache_pools[network] = (now, fallback)
        return fallback

    # ---------- Yield and 24h change ----------

    def _with_market_stats(self, network: NetworkId, pools: list[SubnetPool]) -> list[SubnetPool]:
        stats = self._cache_stats.get(network, (0.0, {}))[1]
        merged = []
        for pool in pools:
            known = stats.get(pool.netuid, {}) if pool.source == "live" else {}
            old = known.get("price24hAgo")
            merged.append(
                pool.model_copy(
                    update={
                        "rawApy": known.get("rawApy"),
                        "netApy": known.get("netApy"),
                        # "or 0.0" turns -0.0 into 0.0
                        "change24h": (round((pool.alphaPrice / old - 1.0) * 100.0, 1) or 0.0) if old else None,
                    }
                )
            )
        return merged

    def refresh_market_stats_soon(self, network: NetworkId) -> None:
        """Refresh in the background, so a slow archive node never delays prices."""
        cached = self._cache_stats.get(network)
        task = self._stats_tasks.get(network)
        if (cached and time.time() - cached[0] < MARKET_STATS_TTL) or (task and not task.done()):
            return
        self._stats_tasks[network] = asyncio.create_task(self.refresh_market_stats(network))

    async def refresh_market_stats(self, network: NetworkId) -> None:
        await self.get_pools(network)  # The list itself comes first, so these large reads do not slow it down
        # After a partial failure only the missing half is read again, not the megabytes behind the other.
        sources = {"yields": self._fetch_yields, "prices": self._fetch_prices_24h_ago}
        due = [
            name
            for name in sources
            if time.time() - self._stats_parts.get((network, name), (0.0, {}))[0] >= MARKET_STATS_TTL - MARKET_STATS_RETRY
        ]

        async def read(name: str) -> bool:
            try:
                part = await sources[name](network)
            except Exception as exc:
                log.warning("Market stats unavailable on %s: %s", network, exc)
                return False
            self._stats_parts[(network, name)] = (time.time(), part)
            self._publish_stats(network, complete=False)  # Yields take far longer than prices, so show each as it comes
            return True

        self._publish_stats(network, complete=all(await asyncio.gather(*(read(name) for name in due))))

    def _publish_stats(self, network: NetworkId, complete: bool) -> None:
        now = time.time()
        stats: dict[int, dict[str, float]] = {}
        for name in ("yields", "prices"):
            fetched_at, part = self._stats_parts.get((network, name), (0.0, {}))
            if now - fetched_at > MARKET_STATS_MAX_AGE:
                continue  # Too old to stand in for a failed refresh.
            for netuid, values in part.items():
                stats.setdefault(netuid, {}).update(values)
        # When something is missing, count this result as nearly expired so the next try comes soon.
        self._cache_stats[network] = (now if complete else now - MARKET_STATS_TTL + MARKET_STATS_RETRY, stats)

    async def warm_up(self) -> None:
        """Read both networks before anyone asks, so the first page to open does not have to wait."""
        await asyncio.gather(*(self.get_pools(network) for network in ENDPOINTS))
        for network in ENDPOINTS:  # One at a time, as these are megabytes to read
            self.refresh_market_stats_soon(network)
            if task := self._stats_tasks.get(network):
                await asyncio.shield(task)

    @asynccontextmanager
    async def _side_connection(self, url: str) -> AsyncIterator[Callable[[str, list[Any]], Awaitable[Any]]]:
        """
        A connection of its own for slow bulk reads, so they never hold up prices or trades.
        Several calls may wait on it at once.
        """
        async with websockets.connect(url, open_timeout=10, close_timeout=2, max_size=MAX_REPLY_BYTES) as ws:
            waiting: dict[int, asyncio.Future[Any]] = {}
            ids = itertools.count(1)

            async def listen() -> None:
                try:
                    async for raw in ws:
                        reply = json.loads(raw)
                        found = waiting.pop(reply.get("id"), None)
                        if found and not found.done():
                            found.set_result(reply)
                finally:
                    for left in waiting.values():
                        if not left.done():
                            left.set_exception(RuntimeError("The node closed the connection."))

            async def call(method: str, params: list[Any]) -> Any:
                if listener.done():
                    raise RuntimeError("The node closed the connection.")
                request = next(ids)
                answer = waiting[request] = asyncio.get_running_loop().create_future()
                try:
                    await ws.send(json.dumps({"jsonrpc": "2.0", "id": request, "method": method, "params": params}))
                    reply = await asyncio.wait_for(answer, timeout=30)
                finally:
                    waiting.pop(request, None)
                if "error" in reply:
                    raise RuntimeError(reply["error"])
                return reply["result"]

            listener = asyncio.create_task(listen())
            try:
                yield call
            finally:
                listener.cancel()
                await asyncio.gather(listener, return_exceptions=True)

    async def _fetch_yields(self, network: NetworkId) -> dict[int, dict[str, float]]:
        """
        Stake-weighted yield across the validators paying on each subnet, over the last week and compounded
        over a year. Where that is not known, from the latest payout. Measured in Alpha, not TAO.
        """
        subnets = await self._subnets(network)
        take_prefix = storage_prefix("Delegates")
        async with self._side_connection(ENDPOINTS[network]) as call:
            # Keys are prefix + netuid (2 bytes) + hashed hotkey (48 bytes).
            rows: list[tuple[int, str, str, tuple[str, str, str]]] = []
            for key in await paged_keys_at_once(call, storage_prefix("AlphaDividendsPerSubnet")):
                netuid, hashed_hotkey = netuid_from_hex(key[66:70]), key[70:]
                if netuid in subnets:
                    rows.append((netuid, key, take_prefix + hashed_hotkey, share_keys(hashed_hotkey, key[66:70])))
            tempo_keys = {n: storage_key_u16_identity("SubtensorModule", "Tempo", n) for n in {row[0] for row in rows}}
            values = await read_values(
                call, list({*(k for _, *keys, places in rows for k in (*keys, places[0])), *tempo_keys.values()})
            )
            # Only validators that count are worth looking up a week back. It saves the node tens of megabytes.
            paying: dict[int, int] = {}
            for netuid, _, _, places in rows:
                paying[netuid] = paying.get(netuid, 0) + (decode_uint_le(values.get(places[0])) or 0)
            large = [
                places
                for netuid, _, _, places in rows
                if (decode_uint_le(values.get(places[0])) or 0) * 100 >= paying[netuid] * MIN_VALIDATOR_SHARE_PCT
            ]
            values.update(await read_values(call, [k for places in large for k in places[1:]]))

        week_ago: dict[str, Optional[str]] = {}
        try:
            week_ago = await self._read_week_ago(network, [k for places in large for k in places])
        except Exception as exc:
            log.warning("Using only the latest payouts on %s: %s", network, exc)

        totals: dict[int, list[float]] = {}
        weeks: dict[int, list[float]] = {}  # Stake with a week of history, and what that week added to it
        for netuid, dividend_key, take_key, (stake_key, shares_key, pool_key) in rows:
            take_raw = decode_uint_le(values.get(take_key))
            take = DEFAULT_VALIDATOR_TAKE if take_raw is None else take_raw / 65535
            dividend = decode_uint_le(values.get(dividend_key)) or 0  # Already net of take
            total = totals.setdefault(netuid, [0.0, 0.0, 0.0])
            total[0] += dividend
            total[1] += dividend / (1.0 - take) if take < 1.0 else 0.0
            stake = decode_uint_le(values.get(stake_key)) or 0
            total[2] += stake
            before, after = (share_price(at.get(stake_key), at.get(shares_key)) for at in (week_ago, values))
            if before and after and week_ago.get(pool_key) == values.get(pool_key):
                week = weeks.setdefault(netuid, [0.0, 0.0])
                week[0] += stake
                week[1] += stake * max(0.0, after / before - 1.0)

        yields: dict[int, dict[str, float]] = {}
        for netuid, (net, gross, stake) in totals.items():
            tempo = decode_uint_le(values.get(tempo_keys[netuid]))
            if not tempo or stake <= 0 or net <= 0:
                continue
            epochs = BLOCKS_PER_DAY * 365 / (tempo + 1)
            rate = net / stake
            known, earned = weeks.get(netuid, (0.0, 0.0))
            if known >= stake / 2 and earned > 0:
                rate, epochs = earned / known, 365 / HISTORY_DAYS
            net_apy, raw_apy = compound_pct(rate, epochs), compound_pct(rate * gross / net, epochs)
            if net_apy is not None and raw_apy is not None:
                yields[netuid] = {"netApy": net_apy, "rawApy": raw_apy}
        return yields

    async def _read_week_ago(self, network: NetworkId, keys: list[str]) -> dict[str, Optional[str]]:
        async with self._side_connection(HISTORY_ENDPOINTS[network]) as call:
            block = int((await call("chain_getHeader", []))["number"], 16) - HISTORY_DAYS * BLOCKS_PER_DAY
            return await read_values(call, keys, await call("chain_getBlockHash", [block])) if block > 0 else {}

    async def get_validators(self, network: NetworkId, netuid: int, recent: bool = False) -> list[Validator]:
        """
        Everyone who paid stakers on this subnet at its latest payout, recommended first, then by stake.
        Empty if nobody did. Raises ChainUnavailable if that could not be read.
        `recent` adds those who missed the latest payout but paid at some point in the last week.
        """
        validators = await self._all_validators(network, netuid)
        return validators if recent else [v for v in validators if v.paying]

    async def _all_validators(self, network: NetworkId, netuid: int) -> list[Validator]:
        key = (network, netuid)
        cached = self._cache_validators.get(key)
        if cached and time.time() - cached[0] < VALIDATORS_TTL:
            return cached[1]
        read = self._validator_reads.get(key)
        if read is None or read.done():  # Many visitors asking at once share one read.
            read = self._validator_reads[key] = asyncio.create_task(self._fetch_validators(network, netuid))
        try:
            validators = await asyncio.shield(read)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            if cached:
                return cached[1]
            raise ChainUnavailable("Validators could not be read from the chain. Try again in a moment.") from exc
        finally:
            if read.done():
                self._validator_reads.pop(key, None)
        # Without any history, count this as nearly expired so the next try comes soon.
        age = 0.0 if any(v.apyDays for v in validators) else VALIDATORS_TTL - 60.0
        self._cache_validators[key] = (time.time() - age, validators)
        return validators

    async def _read_past_week(
        self, network: NetworkId, netuid_hex: str, paying: Awaitable[set[str]]
    ) -> tuple[set[str], list[dict[str, Optional[str]]]]:
        """
        The stake, shares and pool generation of each validator 1 to 7 days ago, newest first.
        Covers those `paying` now and anyone else who paid stakers on one of those days, and returns them all.
        """
        dividends = storage_prefix("AlphaDividendsPerSubnet") + netuid_hex
        async with self._side_connection(HISTORY_ENDPOINTS[network]) as call:
            head = int((await call("chain_getHeader", []))["number"], 16)
            blocks = [head - day * BLOCKS_PER_DAY for day in range(1, HISTORY_DAYS + 1)]
            hashes = await asyncio.gather(*(call("chain_getBlockHash", [b]) for b in blocks if b > 0))
            paid = await asyncio.gather(*(paged_keys(call, dividends, h) for h in hashes))
            hashed = await paying | {key[70:] for page in paid for key in page}
            keys = [k for h in hashed for k in share_keys(h, netuid_hex)]
            return hashed, list(await asyncio.gather(*(read_values(call, keys, h) for h in hashes)))

    async def _fetch_validators(self, network: NetworkId, netuid: int) -> list[Validator]:
        suffix = struct.pack("<H", netuid).hex()
        take_prefix = storage_prefix("Delegates")
        owner_prefix, identity_prefix = storage_prefix("Owner"), storage_prefix("IdentitiesV2")
        tempo_key = storage_prefix("Tempo") + suffix
        # Keys are prefix (66 characters with 0x), netuid (4), then the hashed hotkey ending in the hotkey itself.
        dividends = storage_prefix("AlphaDividendsPerSubnet") + suffix
        paying: asyncio.Future[set[str]] = asyncio.get_running_loop().create_future()

        async def read_history() -> tuple[set[str], list[dict[str, Optional[str]]]]:
            return await asyncio.wait_for(self._read_past_week(network, suffix, paying), HISTORY_TIMEOUT)

        # Started before connecting for the latest figures, so nobody waits for one and then the other.
        history = asyncio.create_task(read_history())
        try:
            async with self._side_connection(ENDPOINTS[network]) as call:
                found = {key[70:] for key in await paged_keys(call, dividends)}
                paying.set_result(found)
                past: list[dict[str, Optional[str]]] = []
                try:
                    found, past = await history
                except Exception as exc:
                    log.warning("Using only the latest payout for SN%s on %s: %r", netuid, network, exc)
                hashed = sorted(found)
                values = await read_values(
                    call,
                    [tempo_key]
                    + [k for h in hashed for k in (dividends + h, take_prefix + h, owner_prefix + h, *share_keys(h, suffix))],
                )
                owners = {h: values.get(owner_prefix + h) for h in hashed}
                identity_keys = {
                    owner: identity_prefix + hashlib.blake2b(bytes.fromhex(owner[2:]), digest_size=16).hexdigest() + owner[2:]
                    for owner in owners.values()
                    if owner
                }
                identities = await read_values(call, list(identity_keys.values()))
        finally:
            history.cancel()
            await asyncio.gather(history, return_exceptions=True)

        tempo = decode_uint_le(values.get(tempo_key))
        stakes = {h: decode_uint_le(values.get(share_keys(h, suffix)[0])) or 0 for h in hashed}
        total = sum(stakes.values())
        if not tempo or not total:
            return []
        validators = []
        for h in hashed:
            dividend, stake = decode_uint_le(values.get(dividends + h)) or 0, stakes[h]
            week = weekly_return([values, *past], share_keys(h, suffix))
            if not stake or not (dividend or (week and week.days_paid)):
                continue
            if week and dividend and not week.days_paid:
                week = None  # This subnet pays less than once a week.
            take = decode_uint_le(values.get(take_prefix + h))
            owner = owners[h]
            validators.append(
                Validator(
                    hotkey=pubkey_to_ss58(bytes.fromhex(h[-64:])),
                    name=decode_subnet_identity(identities.get(identity_keys[owner])).name if owner else "",
                    netApy=compound_pct(week.rate, 365 / week.days)
                    if week
                    else compound_pct(dividend / stake, BLOCKS_PER_DAY * 365 / (tempo + 1)),
                    apyDays=week.days if week else 0,
                    # On a subnet that pays less than daily, a day without a payout says nothing.
                    daysPaid=week.days_paid if week and tempo < BLOCKS_PER_DAY else None,
                    paying=dividend > 0,
                    takePct=round((DEFAULT_VALIDATOR_TAKE if take is None else take / 65535) * 100, 1),
                    stakedAlpha=round(stake / RAO, 2),
                    sharePct=round(stake / total * 100, 2),
                )
            )
        best = recommend_validator(validators)
        if best:
            best.recommended = True
        return sorted(validators, key=lambda v: (not v.recommended, -v.stakedAlpha))

    async def _fetch_prices_24h_ago(self, network: NetworkId) -> dict[int, dict[str, float]]:
        subnets = await self._subnets(network)
        block = await self.get_live_block(network) - BLOCKS_PER_DAY
        keys = {n: reserve_keys(n) for n in subnets}
        async with self._side_connection(HISTORY_ENDPOINTS[network]) as call:
            block_hash = await call("chain_getBlockHash", [block])
            result = await call("state_queryStorageAt", [[k for pair in keys.values() for k in pair], block_hash])
        values = dict(result[0]["changes"])
        prices = {}
        for netuid, (tao_key, alpha_key) in keys.items():
            tao, alpha = decode_u64_le(values.get(tao_key)), decode_u64_le(values.get(alpha_key))
            if tao and alpha:
                prices[netuid] = {"price24hAgo": tao / alpha}
        return prices

    # ---------- Subnets and pools ----------

    async def _subnets(self, network: NetworkId) -> dict[int, SubnetIdentity]:
        """
        Every subnet with an Alpha pool, including those not open for staking, with the name and
        logo its owner set on-chain, if any.
        Names and membership change rarely, so this is read far less often than prices.
        """
        cached = self._cache_subnets.get(network)
        if cached and time.time() - cached[0] < SUBNETS_TTL:
            return cached[1]
        read = self._read_once("subnets", network, self._read_subnets)
        return cached[1] if cached else await asyncio.shield(read)  # An old list will do while a new one is read

    async def _read_subnets(self, network: NetworkId) -> dict[int, SubnetIdentity]:
        cached = self._cache_subnets.get(network)

        async def call(method: str, params: list[Any]) -> Any:
            return (await self._rpc_batch(network, [(method, params)]))[0]

        try:
            netuids = [netuid_from_hex(k[-4:]) for k in await paged_keys(call, storage_prefix("NetworksAdded"))]
            keys = {
                n: (
                    storage_key_u16_identity("SubtensorModule", "SubtokenEnabled", n),
                    storage_key_u16_identity("SubtensorModule", "SubnetMechanism", n),
                    storage_key_u16_blake2_concat("SubtensorModule", "SubnetIdentitiesV3", n),
                )
                for n in netuids
            }
            result = await call("state_queryStorageAt", [[k for group in keys.values() for k in group]])
            values = dict(result[0]["changes"])
            subnets = {
                n: decode_subnet_identity(values.get(identity))._replace(open=bool(decode_uint_le(values.get(enabled))))
                for n, (enabled, mechanism, identity) in sorted(keys.items())
                # Mechanism 1 is a subnet with its own Alpha pool. Root and stable subnets have none.
                if n != 0 and decode_uint_le(values.get(mechanism)) == 1
            }
        except Exception:
            if cached:
                return cached[1]  # An old list beats none; reserves are still read fresh.
            raise
        self._cache_subnets[network] = (time.time(), subnets)
        return subnets

    async def _fetch_live_pools_rpc(self, network: NetworkId, only: Optional[set[int]] = None) -> list[SubnetPool]:
        """Current reserves of every subnet, or just those in `only`. Some may not be open for staking."""
        try:
            subnets = await self._subnets(network)
            keys = {n: reserve_keys(n) for n in subnets if only is None or n in only}
            header, result = await self._rpc_batch(
                network,
                [
                    ("chain_getHeader", []),
                    ("state_queryStorageAt", [[k for pair in keys.values() for k in pair]]),
                ],
            )
            if header and "number" in header:
                self._cache_block[network] = (time.time(), int(header["number"], 16))
            values = dict(result[0]["changes"])
        except Exception as exc:
            log.warning("Could not read pools on %s: %s", network, exc)
            return []

        reserves = {}
        for netuid, (tao_key, alpha_key) in keys.items():
            tao, alpha = decode_u64_le(values.get(tao_key)) or 0, decode_u64_le(values.get(alpha_key)) or 0
            # A locked subnet is only ever looked up, so even a tiny pool is worth listing.
            if tao >= (MIN_POOL_TAO * RAO if subnets[netuid].open else 1) and alpha > 0:
                reserves[netuid] = (tao / RAO, alpha / RAO)
        total_tao = sum(tao for tao, _ in reserves.values())
        return [
            SubnetPool(
                netuid=netuid,
                name=subnets[netuid].name,
                logoUrl=subnets[netuid].logo_url,
                stakingOpen=subnets[netuid].open,
                alphaPrice=round(tao / alpha, 9),
                liquidityTao=round(tao, 2),
                alphaReserve=round(alpha, 2),
                emissionPct=round(tao / total_tao * 100.0, 2),
                source="live",
            )
            for netuid, (tao, alpha) in reserves.items()
        ]

    def select_wallet(self, mode: Literal["sandbox", "local"], wallet_name: Optional[str] = None) -> None:
        if mode == "local":
            if public_demo():
                raise WalletError("This hosted demo only has a sandbox. Run Lexeme locally to use your own wallet.")
            if wallet_name and all(w.name != wallet_name for w in discover_local_wallets()):
                raise WalletError(f"No local wallet named '{wallet_name}'.")
        self._wallet_mode = mode
        if wallet_name:
            self._selected_wallet_name = wallet_name
        if self._storage:
            self._storage.set_state(
                "active_wallet",
                {"mode": self._wallet_mode, "walletName": self._selected_wallet_name},
            )

    def unlock_wallet(self, name: str, passphrase: str) -> None:
        """Keep a wallet's key in memory so the daemon can sign unattended until it stops."""
        self._unlocked[name] = keystore.load_mnemonic(name, passphrase)

    def key_status(self, name: str) -> Literal["none", "plaintext", "locked", "unlocked"]:
        fmt = keystore.key_format(name)
        if fmt != "encrypted":
            return fmt
        return "unlocked" if name in self._unlocked else "locked"

    @staticmethod
    def require_mainnet_key(network: NetworkId, name: str) -> None:
        """Mainnet has to be unlocked by the operator, and only takes orders from an encrypted key."""
        if network != "finney":
            return
        if not mainnet_enabled():
            raise MainnetLocked(MAINNET_LOCKED_MESSAGE)
        if keystore.key_format(name) == "plaintext":
            raise WalletError(f"Encrypt this key before using mainnet: lexeme wallet encrypt --name {name}")

    def _signing_mnemonic(self, network: NetworkId, name: str) -> str:
        if public_demo():
            raise WalletError("This hosted demo cannot sign transactions.")
        self.require_mainnet_key(network, name)
        return self._unlocked.get(name) or keystore.load_mnemonic(name)

    def check_key(self, network: NetworkId, name: str) -> None:
        """Raise unless this wallet could sign right now. Nothing is signed."""
        mnemonic = self._signing_mnemonic(network, name)
        if not self._sdk_available:
            raise LexemeError("substrate-interface is not installed: pip install substrate-interface")
        from substrateinterface import Keypair  # type: ignore

        try:
            address = Keypair.create_from_mnemonic(mnemonic, ss58_format=42).ss58_address
        except Exception:
            raise WalletError(f"The key of '{name}' could not be opened.") from None
        if address != self.address_of(name):
            raise WalletError(f"The key of '{name}' belongs to a different address.")

    def reset_sandbox(self, seed_portfolio: bool = False) -> None:
        self._wallet_mode = "sandbox"
        if seed_portfolio:
            self._save_sandbox(200.0, {1: 150.0, 64: 90.0, 18: 60.0}, {})
        else:
            if self._storage:
                self._storage.clear_all(wallet_key=self.wallet_key)
            self._save_sandbox(SANDBOX_START_TAO, {}, {})
        self._save_sandbox(SANDBOX_START_TAO, {}, {}, network="finney")
        if self._storage:
            self._storage.set_state(
                "active_wallet",
                {"mode": "sandbox", "walletName": self._selected_wallet_name},
            )

    def topup_sandbox(self, amount: float = 100.0, network: NetworkId = "testnet") -> None:
        free, staked = self._load_sandbox(network)
        self._save_sandbox(free + max(0.0, amount), staked, network=network)

    async def get_live_free_tao(self, network: NetworkId, ss58_address: str) -> Optional[float]:
        """Read real live free TAO balance directly from Subtensor System::Account (cached 10s)."""
        now = time.time()
        ckey = (network, ss58_address)
        cached = self._cache_balance.get(ckey)
        if cached and now - cached[0] < 10.0:
            return cached[1]

        pubkey = ss58_to_pubkey(ss58_address)
        if not pubkey:
            return cached[1] if cached else None
        try:
            key = storage_key_system_account(pubkey)
            results = await self._rpc_batch(network, [("state_getStorage", [key])], timeout=6.0)
            rao = decode_system_account_free_rao(results[0])
            val = 0.0 if rao is None else round(rao / 1e9, 4)
            self._cache_balance[ckey] = (now, val)
            return val
        except Exception:
            return cached[1] if cached else None

    @staticmethod
    def address_of(name: str) -> str:
        address = next((w.fullAddress for w in discover_local_wallets() if w.name == name), None)
        if not address:
            raise WalletError(f"No local wallet named '{name}'.")
        return address

    async def get_stake_positions(
        self, network: NetworkId, ss58_address: str, max_age: float = 10.0
    ) -> list[StakePosition]:
        """Everything this coldkey has staked, read from the chain, wherever it was staked from."""
        ckey = (network, ss58_address)
        cached = self._cache_stakes.get(ckey)
        if cached and time.time() - cached[0] < max_age:
            return cached[1]
        pubkey = ss58_to_pubkey(ss58_address)
        if not pubkey:
            raise WalletError("This wallet's address could not be read.")
        try:
            results = await self._rpc_batch(
                network,
                [("state_call", ["StakeInfoRuntimeApi_get_stake_info_for_coldkey", "0x" + pubkey.hex()])],
            )
            positions = decode_stake_info(results[0])
        except Exception as exc:
            raise ChainUnavailable("Your staked positions could not be read from the chain.") from exc
        self._cache_stakes[ckey] = (time.time(), positions)
        return positions

    async def missing_stake(
        self, network: NetworkId, netuid: int, amount_tao: float, sale: Optional[tuple[str, int]], moving: bool
    ) -> Optional[str]:
        """Why the selected wallet could not sell this now, or None if it could."""
        if self._wallet_mode != "local":
            return sandbox_shortage(netuid, amount_tao, self._load_sandbox(network)[1].get(netuid, 0.0), moving)
        if sale is None:
            return None
        positions = await self.get_stake_positions(network, self.address_of(self._selected_wallet_name))
        pool = (await self.get_live_pools(network)).get(netuid)
        return sale_shortage(positions, netuid, sale, pool.alphaPrice, moving) if pool else None

    async def get_held_yields(self, network: NetworkId) -> dict[int, Optional[float]]:
        """
        Net APY this wallet earns on each subnet it holds, from the validators its stake is really with.
        A validator that paid nothing in the last week counts as zero. None where that could not be read.
        """
        staked = (await self.get_wallet(network)).stakedByNetuid
        at_once = asyncio.Semaphore(3)  # Each subnet not read lately opens its own connection to the public node.

        async def earned(netuid: int) -> Optional[float]:
            async with at_once:
                try:
                    if not await self.get_validators(network, netuid, recent=True):
                        return 0.0
                    held = await self.get_holdings(network, netuid, max_age=10.0)
                except ChainUnavailable:
                    return None
            total = sum(h.amountTao for h in held)
            if not total or any(h.paying and h.netApy is None for h in held):
                return None
            return round(sum(h.amountTao * (h.netApy or 0.0) for h in held) / total, 1)

        netuids = [n for n, amount in staked.items() if amount >= 0.005]
        return dict(zip(netuids, await asyncio.gather(*(earned(n) for n in netuids))))

    async def get_holdings(self, network: NetworkId, netuid: int, max_age: float = 0.0) -> list[StakeHolding]:
        """Who this wallet's stake on a subnet is with, largest first. Read fresh from the chain by default."""
        pool = (await self.get_live_pools(network)).get(netuid)
        if pool is None:
            return []
        validators = {v.hotkey: v for v in await self.get_validators(network, netuid, recent=True)}
        if self._wallet_mode == "local":
            positions = await self.get_stake_positions(network, self.address_of(self._selected_wallet_name), max_age=max_age)
            held = {
                pubkey_to_ss58(bytes.fromhex(p.hotkey[2:])): p.alpha_rao / RAO for p in positions if p.netuid == netuid
            }
        else:
            _, staked = self._load_sandbox(network)
            alpha = staked.get(netuid, 0.0) / pool.alphaPrice if network == "testnet" else 0.0
            shares = self._sandbox_validators(network).get(netuid, {})
            held = {hotkey: alpha * share for hotkey, share in shares.items()}
            rest = 1.0 - sum(shares.values())
            if validators and rest > 1e-6:
                # Sandbox stake nobody chose a validator for. Count it as being with the largest.
                paying = [v for v in validators.values() if v.paying] or list(validators.values())
                largest = max(paying, key=lambda v: v.stakedAlpha).hotkey
                held[largest] = held.get(largest, 0.0) + alpha * rest
        holdings = []
        for hotkey, amount in held.items():
            if amount * pool.alphaPrice < 0.005:
                continue
            known = validators.get(hotkey)
            holdings.append(
                StakeHolding(
                    netuid=netuid,
                    hotkey=hotkey,
                    name=known.name if known else "",
                    amountTao=round(amount * pool.alphaPrice, 4),
                    alpha=round(amount, 4),
                    netApy=known.netApy if known else None,
                    paying=known is not None and known.paying,
                )
            )
        return sorted(holdings, key=lambda h: -h.amountTao)

    async def _value_stakes(
        self, network: NetworkId, positions: list[StakePosition]
    ) -> tuple[dict[int, float], float]:
        """TAO value per listed subnet, plus the total held anywhere else."""
        pools = await self.get_live_pools(network)
        listed: dict[int, float] = {}
        unlisted: list[StakePosition] = []
        for p in positions:
            if p.netuid in pools:
                listed[p.netuid] = listed.get(p.netuid, 0.0) + p.alpha_rao / RAO * pools[p.netuid].alphaPrice
            else:
                unlisted.append(p)
        other = 0.0
        if unlisted:
            try:
                rows = (await self._rpc_batch(network, [("swap_currentAlphaPriceAll", [])]))[0]
            except Exception as exc:
                raise ChainUnavailable("Some staked positions could not be priced.") from exc
            prices = {int(row["netuid"]): int(row["price"]) / RAO for row in rows}
            other = sum(p.alpha_rao / RAO * prices.get(p.netuid, 0.0) for p in unlisted)
        return {n: round(v, 4) for n, v in listed.items() if v >= 0.005}, round(other, 4)

    async def get_wallet(self, network: NetworkId = "testnet") -> WalletState:
        """Return either the sandbox or selected local ~/.bittensor/wallets/<name> with live on-chain balance."""
        local_wallets = discover_local_wallets()

        if self._wallet_mode == "local":
            chosen = next((w for w in local_wallets if w.name == self._selected_wallet_name), None)
            if not chosen and local_wallets:
                chosen = local_wallets[0]
            if chosen:
                live_free = await self.get_live_free_tao(network, chosen.fullAddress)
                balances_live = live_free is not None
                staked_map: dict[int, float] = {}
                other_staked = 0.0
                try:
                    positions = await self.get_stake_positions(network, chosen.fullAddress)
                    staked_map, other_staked = await self._value_stakes(network, positions)
                except ChainUnavailable:
                    balances_live = False
                return WalletState(
                    mode="local",
                    walletName=chosen.name,
                    address=chosen.address,
                    fullAddress=chosen.fullAddress,
                    freeTao=live_free if live_free is not None else 0.0,
                    stakedTao=round(sum(staked_map.values()), 4),
                    custody="Local Coldkey",
                    stakedByNetuid=staked_map,
                    walletReady=self._sdk_available,
                    keyStatus=self.key_status(chosen.name),
                    balancesLive=balances_live,
                    otherStakedTao=other_staked,
                    network=network,
                    availableLocalWallets=local_wallets,
                )

        sandbox_free, sandbox_staked = self._load_sandbox(network)

        # Stake on a subnet that is closed cannot be traded, so it is counted apart, as for a real wallet.
        try:
            pools = await self.get_live_pools(network)
            closed = sum(tao for n, tao in sandbox_staked.items() if n not in pools)
            sandbox_staked = {n: tao for n, tao in sandbox_staked.items() if n in pools}
        except ChainUnavailable:
            closed = 0.0
        return WalletState(
            mode="sandbox",
            walletName="sandbox",
            address="5Grw...utQY",
            fullAddress="5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY",
            freeTao=round(sandbox_free, 4),
            stakedTao=round(sum(sandbox_staked.values()), 4),
            otherStakedTao=round(closed, 4),
            custody="Sandbox",
            stakedByNetuid=sandbox_staked,
            walletReady=True,
            network=network,
            availableLocalWallets=local_wallets,
        )

    def _submit_onchain_sync(
        self,
        network: NetworkId,
        mnemonic: str,
        direction: str,
        netuid: int,
        amount_tao: float,
        max_slippage_pct: float,
        alpha_price: float,
        positions: list[StakePosition],
        from_netuid: Optional[int],
        to_netuid: Optional[int],
        to_alpha_price: float,
        sale: Optional[tuple[str, int]],
        validator: Optional[str],
        price_limit: Optional[float] = None,
        before_send: Optional[Callable[[], None]] = None,
    ) -> tuple[str, int]:
        """Blocking SubstrateInterface sign + submit, run via asyncio.to_thread."""
        from substrateinterface import Keypair, SubstrateInterface  # type: ignore
        from substrateinterface.exceptions import SubstrateRequestException  # type: ignore

        keypair = Keypair.create_from_mnemonic(mnemonic, ss58_format=42)
        substrate = SubstrateInterface(url=ENDPOINTS[network])
        try:

            def resolve_hotkey(nid: int) -> str:
                if validator:
                    return validator
                # Nobody on this subnet is paying stakers, so there is no better choice than its first validator.
                ckey = (network, nid)
                if ckey in self._cache_hotkey:
                    return self._cache_hotkey[ckey]
                hk = substrate.query("SubtensorModule", "Keys", [nid, 0]).value
                if not hk or not isinstance(hk, str):
                    raise LexemeError(f"No registered validator hotkey found on SN{nid}")
                self._cache_hotkey[ckey] = hk
                return hk

            name, params = build_stake_call(
                direction=direction,
                netuid=netuid,
                amount_tao=amount_tao,
                max_slippage_pct=max_slippage_pct,
                alpha_price=alpha_price,
                positions=positions,
                from_netuid=from_netuid,
                to_netuid=to_netuid,
                to_alpha_price=to_alpha_price,
                resolve_hotkey=resolve_hotkey,
                sale=sale,
                price_limit=price_limit,
            )
            call = substrate.compose_call(call_module="SubtensorModule", call_function=name, call_params=params)
            extrinsic = substrate.create_signed_extrinsic(call=call, keypair=keypair)
            if before_send:
                before_send()
            try:
                receipt = substrate.submit_extrinsic(extrinsic, wait_for_inclusion=True)
                error = None if receipt.is_success else receipt.error_message or "Transaction failed."
                block = int(substrate.get_block_number(receipt.block_hash))
            except SubstrateRequestException as exc:
                raise submission_error(exc) from exc
            except Exception as exc:
                raise LexemeError(UNCONFIRMED_MESSAGE) from exc
            if error:
                raise chain_error(error)
            return str(receipt.extrinsic_hash), block
        finally:
            substrate.close()

    async def execute_stake_slice(
        self,
        network: NetworkId,
        direction: str,
        netuid: int,
        amount_tao: float,
        max_slippage_pct: float,
        dry_run: bool,
        alpha_price: float = 0.01,
        from_netuid: Optional[int] = None,
        to_netuid: Optional[int] = None,
        to_alpha_price: float = 0.0,
        sale: Optional[tuple[str, int]] = None,
        wallet_key: Optional[str] = None,
        validator: Optional[str] = None,
        price_limit: Optional[float] = None,
        before_send: Optional[Callable[[], None]] = None,
    ) -> tuple[Optional[str], int]:
        """
        Execute one slice on-chain (when dry_run=False and local coldkey is selected)
        or run a dry-run or sandbox simulation.
        `before_send` runs at the last moment a real transaction can still be held back, and raises to do so.
        Returns (extrinsic_hash_or_None, block_number).
        """
        if dry_run:
            return None, await self.get_current_block(network)

        # Real on-chain signed extrinsic when in local coldkey mode
        if wallet_key is not None and wallet_key != self.wallet_key:
            raise WalletSwitched("The selected wallet changed, so this slice was not sent.")
        if self._wallet_mode == "local":
            # Everything below uses this name, even if the selection changes while we wait on the chain.
            name = self._selected_wallet_name
            mnemonic = self._signing_mnemonic(network, name)
            if not self._sdk_available:
                raise LexemeError("substrate-interface is not installed: pip install substrate-interface")
            address = self.address_of(name)
            selling = direction in ("unstake", "validator") or from_netuid is not None
            positions = await self.get_stake_positions(network, address, max_age=0.0) if selling else []
            try:
                return await asyncio.to_thread(
                    self._submit_onchain_sync,
                    network,
                    mnemonic,
                    direction,
                    netuid,
                    amount_tao,
                    max_slippage_pct,
                    alpha_price,
                    positions,
                    from_netuid,
                    to_netuid,
                    to_alpha_price,
                    sale,
                    validator,
                    price_limit,
                    before_send,
                )
            finally:
                # Whatever happened, re-read balances from the chain next time.
                self._cache_balance.pop((network, address), None)
                self._cache_stakes.pop((network, address), None)

        block = await self.get_current_block(network)
        # Sandbox mode: update the local play-money ledger. Nothing is sent, so there is no hash.
        # No awaits between load and save, so two slices can never overwrite each other.
        free, staked = self._load_sandbox(network)
        source = netuid if from_netuid is None else from_netuid
        selling = direction in ("unstake", "validator") or from_netuid is not None
        available = staked.get(source, 0.0) if selling else free
        shortage = sandbox_shortage(source, amount_tao, available, moving=from_netuid is not None)
        if shortage:
            raise LexemeError(shortage if selling else "Not enough free TAO for this slice.")
        amount_tao = min(amount_tao, available)
        validators = self._sandbox_validators(network)

        def credit(nid: int) -> None:
            before = staked.get(nid, 0.0)
            staked[nid] = before + amount_tao
            shares = {h: share * before / staked[nid] for h, share in validators.get(nid, {}).items()} if staked[nid] else {}
            if validator and staked[nid]:
                shares[validator] = shares.get(validator, 0.0) + amount_tao / staked[nid]
            validators[nid] = shares

        if direction == "validator" and sale and validator:
            shares = validators.setdefault(netuid, {})
            asked = amount_tao / available if available else 0.0
            unknown = max(0.0, 1.0 - sum(shares.values()))
            moved = shares.pop(sale[0], 0.0)
            if abs(moved + unknown - asked) < abs(moved - asked):
                moved += unknown  # Stake with no known validator was shown as being with this one
            shares[validator] = shares.get(validator, 0.0) + moved
        elif from_netuid is not None and to_netuid is not None:
            staked[from_netuid] = max(0.0, staked.get(from_netuid, 0.0) - amount_tao)
            credit(to_netuid)
        elif direction == "unstake":
            staked[netuid] = max(0.0, staked.get(netuid, 0.0) - amount_tao)
            free += amount_tao
        else:
            free = max(0.0, free - amount_tao)
            credit(netuid)

        self._save_sandbox(free, staked, validators, network=network)
        return None, block
