from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import math
import struct
import time
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any, Callable, Iterator, Literal, NamedTuple, Optional

import websockets

from . import keystore
from .amm import move_limit_price, stake_limit_price, unstake_limit_price
from .config import (
    BLOCK_SECONDS,
    DEFAULT_VALIDATOR_TAKE,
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
from .models import LocalWalletInfo, NetworkStatus, SubnetPool, WalletState

log = logging.getLogger("lexeme")

RAO = 1_000_000_000
BLOCKS_PER_DAY = 86400 // BLOCK_SECONDS
MARKET_STATS_TTL = 600.0
MARKET_STATS_RETRY = 30.0
MARKET_STATS_MAX_AGE = 7200.0
MAX_SHOWN_APY = 10_000.0
SANDBOX_START_TAO = 500.0

# Whose sandbox the current request or daemon tick is for. Only set on the hosted demo.
_sandbox_owner: ContextVar[str] = ContextVar("sandbox_owner", default="sandbox")
MAINNET_LOCKED_MESSAGE = (
    "Finney Mainnet is dry-run only. Set LEXEME_ALLOW_MAINNET=1 to allow live mainnet orders."
)

# Well-known Bittensor subnet names (used to label live on-chain netuids)
SUBNET_NAMES: dict[int, str] = {
    1: "Apex",
    2: "Omron",
    3: "Templar",
    4: "Targon",
    5: "OpenKaito",
    6: "Infinite Games",
    7: "SubVortex",
    8: "PTN",
    9: "Pretraining",
    11: "Dippy",
    13: "Dataverse",
    18: "Zeus",
    19: "Vision",
    21: "Omega Any-to-Any",
    24: "Omega Labs",
    27: "Compute",
    30: "Bettensor",
    34: "BitMind",
    37: "Finetuning",
    44: "Score",
    51: "Lium",
    56: "Gradients",
    62: "Ridges",
    64: "Chutes",
}

TRACKED_NETUIDS = [1, 8, 18, 19, 64, 3, 4, 51, 56, 62, 9, 13, 27, 34, 44]

# Sample prices shown while the RPC is unreachable. Always marked source="fallback"; nothing may trade on them.
FALLBACK_POOLS: list[dict[str, Any]] = [
    {"netuid": 1, "name": "Apex", "alphaPrice": 0.0187, "liquidityTao": 1146.0},
    {"netuid": 8, "name": "PTN", "alphaPrice": 0.0412, "liquidityTao": 1480.0},
    {"netuid": 18, "name": "Zeus", "alphaPrice": 0.0093, "liquidityTao": 612.0},
    {"netuid": 19, "name": "Vision", "alphaPrice": 0.0148, "liquidityTao": 985.0},
    {"netuid": 64, "name": "Chutes", "alphaPrice": 0.1124, "liquidityTao": 2940.0},
    {"netuid": 3, "name": "Templar", "alphaPrice": 0.0296, "liquidityTao": 874.0},
    {"netuid": 4, "name": "Targon", "alphaPrice": 0.0684, "liquidityTao": 1920.0},
    {"netuid": 51, "name": "Lium", "alphaPrice": 0.0531, "liquidityTao": 1735.0},
    {"netuid": 56, "name": "Gradients", "alphaPrice": 0.0327, "liquidityTao": 1310.0},
    {"netuid": 62, "name": "Ridges", "alphaPrice": 0.0458, "liquidityTao": 1065.0},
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
) -> tuple[str, dict[str, Any]]:
    """
    Build the price-limited call for one slice. allow_partial is off, so the chain either
    fills the whole slice inside the limit or rejects it; slice accounting stays exact.
    alpha_price is the price of the subnet being sold on an unstake or move.
    """
    if alpha_price <= 0 or (from_netuid is not None and to_alpha_price <= 0):
        raise ChainUnavailable("No live price for this subnet.")
    # Unstaking and moving are sized in Alpha, staking in TAO.
    alpha_rao = int(amount_tao / alpha_price * RAO)

    def seller(from_subnet: int) -> tuple[str, int]:
        if sale is None:  # Jobs saved before sales were planned per validator
            return pick_unstake_position(positions, from_subnet, alpha_rao)
        hotkey, planned = sale
        held = sum(p.alpha_rao for p in positions if p.netuid == from_subnet and p.hotkey == hotkey)
        if held < planned * 0.98:
            raise LexemeError(f"Your stake on SN{from_subnet} has changed since this order was placed.")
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
    if direction == "unstake":
        hotkey, amount = seller(netuid)
        return "remove_stake_limit", {
            "hotkey": hotkey,
            "netuid": netuid,
            "amount_unstaked": amount,
            "limit_price": math.ceil(unstake_limit_price(alpha_price, max_slippage_pct) * RAO),
            "allow_partial": False,
        }
    return "add_stake_limit", {
        "hotkey": resolve_hotkey(netuid),
        "netuid": netuid,
        "amount_staked": int(round(amount_tao * RAO)),
        "limit_price": math.floor(stake_limit_price(alpha_price, max_slippage_pct) * RAO),
        "allow_partial": False,
    }


# ---------- Live Subtensor Client ----------


class SubtensorClient:
    """
    Live Bittensor Subtensor client.
    - Uses direct Substrate WebSocket JSON-RPC for real-time Finney & Testnet block heights
      and live dTAO pool reserves (SubnetTAO, SubnetAlphaIn) with zero Rust build overhead.
    - Automatically integrates with the official `bittensor` SDK when installed for real
      non-custodial local wallet signing (add_stake, remove_stake, move_stake).
    """

    def __init__(self, storage: Optional[Any] = None) -> None:
        self._unlocked: dict[str, str] = {}  # Mnemonics by wallet name. Memory only, never saved.
        self._cache_stakes: dict[tuple[NetworkId, str], tuple[float, list[StakePosition]]] = {}
        self._cache_stats: dict[NetworkId, tuple[float, dict[int, dict[str, float]]]] = {}
        self._stats_parts: dict[tuple[NetworkId, str], tuple[float, dict[int, dict[str, float]]]] = {}
        self._stats_tasks: dict[NetworkId, asyncio.Task[None]] = {}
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
    def _sandbox_state_key() -> str:
        # "sandbox" -> "sandbox_wallet", "sandbox:<visitor>" -> "sandbox_wallet:<visitor>"
        return _sandbox_owner.get().replace("sandbox", "sandbox_wallet", 1)

    def _load_sandbox(self) -> tuple[float, dict[int, float]]:
        """Free TAO and TAO staked per subnet. A visitor with nothing saved gets a fresh sandbox."""
        key = self._sandbox_state_key()
        saved = (self._storage.get_state(key) if self._storage else self._unsaved_sandboxes.get(key)) or {}
        staked = {int(k): float(v) for k, v in saved.get("stakedByNetuid", {}).items() if float(v) > 0}
        return float(saved.get("freeTao", SANDBOX_START_TAO)), staked

    def _save_sandbox(self, free: float, staked: dict[int, float]) -> None:
        state = {
            "freeTao": round(free, 4),
            "stakedByNetuid": {str(k): round(v, 4) for k, v in staked.items() if v > 0},
        }
        key = self._sandbox_state_key()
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
                max_size=4 * 1024 * 1024,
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
            mode="Live" if network == "testnet" else "Dry-Run",
        )

    async def get_live_pools(self, network: NetworkId, max_age: float = 15.0) -> dict[int, SubnetPool]:
        """Pools by netuid, read from the chain. Anything that trades must use this, not get_pools."""
        pools = await self.get_pools(network, max_age=max_age)
        if any(p.source != "live" for p in pools):
            raise ChainUnavailable("Live pool prices are unavailable, so nothing can be traded right now.")
        return {p.netuid: p for p in pools}

    async def get_pools(self, network: NetworkId = "finney", max_age: float = 15.0) -> list[SubnetPool]:
        now = time.time()
        cached = self._cache_pools.get(network)
        if cached and now - cached[0] < max_age:
            return self._with_market_stats(network, cached[1])

        pools = await self._fetch_live_pools_rpc(network)
        if pools:
            self._cache_pools[network] = (now, pools)
            self._connected[network] = True
            return self._with_market_stats(network, pools)

        self._connected[network] = False
        fallback = [
            SubnetPool(
                netuid=p["netuid"],
                name=p["name"],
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
        yields, prices = await asyncio.gather(
            self._fetch_yields(network), self._fetch_prices_24h_ago(network), return_exceptions=True
        )
        now = time.time()
        failed = False
        for name, part in (("yields", yields), ("prices", prices)):
            if isinstance(part, BaseException):
                log.warning("Market stats unavailable on %s: %s", network, part)
                failed = True
            else:
                self._stats_parts[(network, name)] = (now, part)
        stats: dict[int, dict[str, float]] = {}
        for name in ("yields", "prices"):
            fetched_at, part = self._stats_parts.get((network, name), (0.0, {}))
            if now - fetched_at > MARKET_STATS_MAX_AGE:
                continue  # Too old to stand in for a failed refresh.
            for netuid, values in part.items():
                stats.setdefault(netuid, {}).update(values)
        # After a failure, count this result as nearly expired so the next try comes soon.
        self._cache_stats[network] = (now - MARKET_STATS_TTL + MARKET_STATS_RETRY if failed else now, stats)

    async def _fetch_yields(self, network: NetworkId) -> dict[int, dict[str, float]]:
        """
        Stake-weighted yield across each subnet's validators, from the dividends the chain
        paid in its latest epoch, compounded over a year. Measured in Alpha, not TAO.
        """
        module = twox128("SubtensorModule")
        prefixes = [storage_key_u16_identity("SubtensorModule", "AlphaDividendsPerSubnet", n) for n in TRACKED_NETUIDS]
        key_lists = await self._rpc_batch(network, [("state_getKeysPaged", [p, 512, None]) for p in prefixes])

        calls: list[tuple[str, list[Any]]] = []
        layout: list[tuple[int, str, list[tuple[str, str, str]]]] = []
        for netuid, keys in zip(TRACKED_NETUIDS, key_lists):
            tempo_key = storage_key_u16_identity("SubtensorModule", "Tempo", netuid)
            rows = []
            for dividend_key in keys or []:
                hotkey = bytes.fromhex(dividend_key[-64:])
                hashed = hashlib.blake2b(hotkey, digest_size=16).digest() + hotkey
                stake_key = "0x" + (module + twox128("TotalHotkeyAlpha") + hashed + struct.pack("<H", netuid)).hex()
                take_key = "0x" + (module + twox128("Delegates") + hashed).hex()
                rows.append((dividend_key, stake_key, take_key))
            if rows:
                layout.append((netuid, tempo_key, rows))
                calls.append(("state_queryStorageAt", [[tempo_key, *(k for row in rows for k in row)]]))
        if not calls:
            return {}

        yields: dict[int, dict[str, float]] = {}
        for (netuid, tempo_key, rows), result in zip(layout, await self._rpc_batch(network, calls)):
            values = dict(result[0]["changes"])
            tempo = decode_uint_le(values.get(tempo_key))
            net = gross = stake = 0.0
            for dividend_key, stake_key, take_key in rows:
                take_raw = decode_uint_le(values.get(take_key))
                take = DEFAULT_VALIDATOR_TAKE if take_raw is None else take_raw / 65535
                dividend = decode_uint_le(values.get(dividend_key)) or 0  # Already net of take
                net += dividend
                gross += dividend / (1.0 - take) if take < 1.0 else 0.0
                stake += decode_uint_le(values.get(stake_key)) or 0
            if not tempo or stake <= 0 or net <= 0:
                continue
            epochs = BLOCKS_PER_DAY * 365 / (tempo + 1)
            net_apy, raw_apy = compound_pct(net / stake, epochs), compound_pct(gross / stake, epochs)
            if net_apy is not None and raw_apy is not None:
                yields[netuid] = {"netApy": net_apy, "rawApy": raw_apy}
        return yields

    async def _fetch_prices_24h_ago(self, network: NetworkId) -> dict[int, dict[str, float]]:
        block = await self.get_live_block(network) - BLOCKS_PER_DAY
        async with websockets.connect(HISTORY_ENDPOINTS[network], open_timeout=10, close_timeout=2) as ws:

            async def call(method: str, params: list[Any]) -> Any:
                await ws.send(json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}))
                reply = json.loads(await asyncio.wait_for(ws.recv(), timeout=15))
                if "error" in reply:
                    raise RuntimeError(reply["error"])
                return reply["result"]

            block_hash = await call("chain_getBlockHash", [block])
            keys = {
                n: tuple(storage_key_u16_identity("SubtensorModule", item, n) for item in ("SubnetTAO", "SubnetAlphaIn"))
                for n in TRACKED_NETUIDS
            }
            result = await call("state_queryStorageAt", [[k for pair in keys.values() for k in pair], block_hash])
        values = dict(result[0]["changes"])
        prices = {}
        for netuid, (tao_key, alpha_key) in keys.items():
            tao, alpha = decode_u64_le(values.get(tao_key)), decode_u64_le(values.get(alpha_key))
            if tao and alpha:
                prices[netuid] = {"price24hAgo": tao / alpha}
        return prices

    async def _fetch_live_pools_rpc(self, network: NetworkId) -> list[SubnetPool]:
        """Query SubtensorModule::SubnetTAO and SubnetAlphaIn directly from Subtensor WebSocket."""
        try:
            # Probe both Identity and Blake2_128Concat for netuid 1 first, then batch all tracked netuids
            calls: list[tuple[str, list[Any]]] = [("chain_getHeader", [])]
            for nid in TRACKED_NETUIDS:
                calls.append(("state_getStorage", [storage_key_u16_identity("SubtensorModule", "SubnetTAO", nid)]))
                calls.append(("state_getStorage", [storage_key_u16_identity("SubtensorModule", "SubnetAlphaIn", nid)]))

            results = await self._rpc_batch(network, calls, timeout=8.0)
            header = results[0]
            if header and "number" in header:
                self._cache_block[network] = (time.time(), int(header["number"], 16))

            raw_entries = results[1:]
            # If Identity returned all None, try Blake2_128Concat
            if all(r is None for r in raw_entries):
                calls_b2: list[tuple[str, list[Any]]] = []
                for nid in TRACKED_NETUIDS:
                    calls_b2.append(("state_getStorage", [storage_key_u16_blake2_concat("SubtensorModule", "SubnetTAO", nid)]))
                    calls_b2.append(("state_getStorage", [storage_key_u16_blake2_concat("SubtensorModule", "SubnetAlphaIn", nid)]))
                raw_entries = await self._rpc_batch(network, calls_b2, timeout=8.0)

            parsed_pools: list[SubnetPool] = []
            total_tao_liq = 0.0
            raw_rows: list[tuple[int, float, float]] = []

            for idx, nid in enumerate(TRACKED_NETUIDS):
                tao_rao = decode_u64_le(raw_entries[idx * 2])
                alpha_rao = decode_u64_le(raw_entries[idx * 2 + 1])
                if tao_rao is None or alpha_rao is None or tao_rao <= 0 or alpha_rao <= 0:
                    continue
                tao_in = tao_rao / 1e9
                alpha_in = alpha_rao / 1e9
                if tao_in < 1.0:
                    continue
                total_tao_liq += tao_in
                raw_rows.append((nid, tao_in, alpha_in))

            if not raw_rows:
                return []

            for nid, tao_in, alpha_in in raw_rows:
                price = tao_in / alpha_in
                share = (tao_in / total_tao_liq) * 100.0 if total_tao_liq > 0 else 0.0
                parsed_pools.append(
                    SubnetPool(
                        netuid=nid,
                        name=SUBNET_NAMES.get(nid, f"Subnet {nid}"),
                        alphaPrice=round(price, 9),
                        liquidityTao=round(tao_in, 2),
                        alphaReserve=round(alpha_in, 2),
                        emissionPct=round(share, 2),
                        source="live",
                    )
                )

            return parsed_pools
        except Exception:
            return []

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

    def _key_status(self, name: str) -> Literal["none", "plaintext", "locked", "unlocked"]:
        fmt = keystore.key_format(name)
        if fmt != "encrypted":
            return fmt
        return "unlocked" if name in self._unlocked else "locked"

    def _signing_mnemonic(self, network: NetworkId, name: str) -> str:
        if public_demo():
            raise WalletError("This hosted demo cannot sign transactions.")
        if network == "finney":
            if not mainnet_enabled():
                raise MainnetLocked(MAINNET_LOCKED_MESSAGE)
            if keystore.key_format(name) == "plaintext":
                raise WalletError(f"Encrypt this key before using mainnet: lexeme wallet encrypt --name {name}")
        return self._unlocked.get(name) or keystore.load_mnemonic(name)

    def reset_sandbox(self, seed_portfolio: bool = False) -> None:
        self._wallet_mode = "sandbox"
        if seed_portfolio:
            self._save_sandbox(200.0, {1: 150.0, 64: 90.0, 18: 60.0})
        else:
            if self._storage:
                self._storage.clear_all(wallet_key=self.wallet_key)
            self._save_sandbox(SANDBOX_START_TAO, {})
        if self._storage:
            self._storage.set_state(
                "active_wallet",
                {"mode": "sandbox", "walletName": self._selected_wallet_name},
            )

    def topup_sandbox(self, amount: float = 100.0) -> None:
        free, staked = self._load_sandbox()
        self._save_sandbox(free + max(0.0, amount), staked)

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
        """Return either Testnet Sandbox wallet or selected local ~/.bittensor/wallets/<name> with live on-chain balance."""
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
                    keyStatus=self._key_status(chosen.name),
                    balancesLive=balances_live,
                    otherStakedTao=other_staked,
                    network=network,
                    availableLocalWallets=local_wallets,
                )

        sandbox_free, sandbox_staked = self._load_sandbox()

        # On Finney Mainnet (Dry-Run), keep the sandbox free balance available for dry-run quotes
        # while keeping staked positions separated per network.
        if network == "finney":
            return WalletState(
                mode="sandbox",
                walletName="sandbox",
                address="5Grw...utQY",
                fullAddress="5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY",
                freeTao=round(sandbox_free, 4),
                stakedTao=0.0,
                custody="Testnet Sandbox",
                stakedByNetuid={},
                walletReady=True,
                network=network,
                availableLocalWallets=local_wallets,
            )

        return WalletState(
            mode="sandbox",
            walletName="sandbox",
            address="5Grw...utQY",
            fullAddress="5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY",
            freeTao=round(sandbox_free, 4),
            stakedTao=round(sum(sandbox_staked.values()), 4),
            custody="Testnet Sandbox",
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
    ) -> tuple[str, int]:
        """Blocking SubstrateInterface sign + submit, run via asyncio.to_thread."""
        from substrateinterface import Keypair, SubstrateInterface  # type: ignore
        from substrateinterface.exceptions import SubstrateRequestException  # type: ignore

        keypair = Keypair.create_from_mnemonic(mnemonic, ss58_format=42)
        substrate = SubstrateInterface(url=ENDPOINTS[network])
        try:

            def resolve_hotkey(nid: int) -> str:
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
            )
            call = substrate.compose_call(call_module="SubtensorModule", call_function=name, call_params=params)
            extrinsic = substrate.create_signed_extrinsic(call=call, keypair=keypair)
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
    ) -> tuple[Optional[str], int]:
        """
        Execute one slice on-chain (when dry_run=False and local coldkey is selected)
        or run a non-custodial dry-run / testnet sandbox simulation.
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
            selling = direction == "unstake" or from_netuid is not None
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
                )
            finally:
                # Whatever happened, re-read balances from the chain next time.
                self._cache_balance.pop((network, address), None)
                self._cache_stakes.pop((network, address), None)

        block = await self.get_current_block(network)
        # Sandbox mode: update local sandbox ledger and return deterministic receipt hash.
        # No awaits between load and save, so two slices can never overwrite each other.
        free, staked = self._load_sandbox()
        source = netuid if from_netuid is None else from_netuid
        selling = direction == "unstake" or from_netuid is not None
        available = staked.get(source, 0.0) if selling else free
        # Amounts are kept to 4 decimals, so the last slice may be a hair over what is left.
        if amount_tao > available + max(0.001, amount_tao * 0.02):
            raise LexemeError(
                f"Not enough stake on SN{source} for this slice." if selling else "Not enough free TAO for this slice."
            )
        amount_tao = min(amount_tao, available)
        if from_netuid is not None and to_netuid is not None:
            staked[from_netuid] = max(0.0, staked.get(from_netuid, 0.0) - amount_tao)
            staked[to_netuid] = staked.get(to_netuid, 0.0) + amount_tao
        elif direction == "unstake":
            staked[netuid] = max(0.0, staked.get(netuid, 0.0) - amount_tao)
            free += amount_tao
        else:
            free = max(0.0, free - amount_tao)
            staked[netuid] = staked.get(netuid, 0.0) + amount_tao

        self._save_sandbox(free, staked)

        digest = hashlib.blake2b(
            f"{network}:{direction}:{netuid}:{amount_tao}:{block}:{time.time_ns()}".encode(),
            digest_size=32,
        ).hexdigest()
        return f"0x{digest}", block
