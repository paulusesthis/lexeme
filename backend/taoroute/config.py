from __future__ import annotations

import os
from pathlib import Path
from typing import Literal

NetworkId = Literal["finney", "testnet"]

ENDPOINTS: dict[NetworkId, str] = {
    "finney": os.getenv("TAOROUTE_FINNEY_WS", "wss://entrypoint-finney.opentensor.ai:443"),
    "testnet": os.getenv("TAOROUTE_TESTNET_WS", "wss://test.finney.opentensor.ai:443"),
}

BLOCK_SECONDS = 12
VALIDATOR_TAKE = 0.18
DEFAULT_MAX_SLIPPAGE_PCT = 0.5
CARRY_FACTOR = 0.015
MIN_TWAP_SLICES = 1

DATA_DIR = Path(os.getenv("TAOROUTE_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "taoroute.db"

DEFAULT_WALLET_NAME = os.getenv("TAOROUTE_WALLET_NAME", "default")
DEFAULT_HOTKEY_NAME = os.getenv("TAOROUTE_HOTKEY_NAME", "default")
