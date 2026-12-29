from __future__ import annotations

import os
import secrets
from pathlib import Path
from typing import Literal

NetworkId = Literal["finney", "testnet"]

ENDPOINTS: dict[NetworkId, str] = {
    "finney": os.getenv("TAOROUTE_FINNEY_WS", "wss://entrypoint-finney.opentensor.ai:443"),
    "testnet": os.getenv("TAOROUTE_TESTNET_WS", "wss://test.finney.opentensor.ai:443"),
}

# Only these nodes still hold state from 24h ago; the mainnet entrypoint discards it.
HISTORY_ENDPOINTS: dict[NetworkId, str] = {
    "finney": os.getenv("TAOROUTE_FINNEY_ARCHIVE_WS", "wss://archive.chain.opentensor.ai:443"),
    "testnet": os.getenv("TAOROUTE_TESTNET_ARCHIVE_WS", ENDPOINTS["testnet"]),
}

BLOCK_SECONDS = 12
# What the chain takes from every trade in a subnet pool, before the swap. Its default, used by every subnet
# checked on 2026-12-27. Keep in step with src/lib/trade.ts.
SWAP_FEE = 33 / 65535
# What the network charges to send one stake transaction, about 0.0009 TAO, with a little room.
SLICE_FEE_TAO = 0.001
DEFAULT_VALIDATOR_TAKE = 0.18
DEFAULT_MAX_SLIPPAGE_PCT = 0.5
# Slices are sized 1.5% under the cap, so a small change in the pool does not pause the order.
SLICE_MARGIN = 0.015
MIN_TWAP_SLICES = 1
# How long an order with a price limit waits, unless told otherwise: a day, and never more than a week.
DEFAULT_EXPIRE_BLOCKS = 7200
MAX_EXPIRE_BLOCKS = 7 * 7200
# Every slice is stored and shown, so an unbounded order could exhaust memory. Keep in step with src/lib/trade.ts.
MAX_SLICES = 2000
TAO_SUPPLY = 21_000_000
# Stake worth less than this is too small for the chain to accept on its own.
DUST_TAO = 0.002
# Per visitor on the hosted demo, which anyone can call.
DEMO_MAX_ACTIVE = 20
DEMO_KEPT_JOBS = 50

DATA_DIR = Path(os.getenv("TAOROUTE_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "taoroute.db"

DEFAULT_WALLET_NAME = os.getenv("TAOROUTE_WALLET_NAME", "default")
DEFAULT_HOTKEY_NAME = os.getenv("TAOROUTE_HOTKEY_NAME", "default")


def _flag(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in ("1", "true", "yes")


def _csv(name: str) -> set[str]:
    return {item.strip().rstrip("/") for item in os.getenv(name, "").split(",") if item.strip()}


def mainnet_enabled() -> bool:
    """Live mainnet orders are refused everywhere unless the operator opts in."""
    return _flag("LEXEME_ALLOW_MAINNET") and not public_demo()


def public_demo() -> bool:
    """A hosted, sandbox-only API: no local wallets, no signing, no token."""
    return _flag("LEXEME_PUBLIC_DEMO")


def allowed_origins() -> set[str]:
    local = {f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 4173, 8000)}
    return local | _csv("LEXEME_ALLOWED_ORIGINS")


def allowed_hosts() -> set[str]:
    return {"localhost", "127.0.0.1", "::1"} | _csv("LEXEME_ALLOWED_HOSTS")


def api_token() -> str:
    """The shared secret for the local API, created on first use. The Vite proxy reads the same file."""
    configured = os.getenv("LEXEME_API_TOKEN", "").strip()
    if configured:
        return configured
    path = DATA_DIR / "api-token"
    if path.exists():
        existing = path.read_text(encoding="utf-8").strip()
        if existing:
            return existing
    token = secrets.token_urlsafe(32)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(token)
    return token
