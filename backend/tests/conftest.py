import os
import tempfile

# Set before taoroute is imported, so tests never touch the real database, token or wallets.
os.environ["TAOROUTE_DATA_DIR"] = tempfile.mkdtemp(prefix="lexeme-tests-")
for name in ("LEXEME_ALLOW_MAINNET", "LEXEME_PUBLIC_DEMO", "LEXEME_API_TOKEN", "LEXEME_WALLET_PASSPHRASE"):
    os.environ.pop(name, None)

import pytest

from taoroute import keystore
from taoroute.engine import ExecutionEngine
from taoroute.errors import ChainUnavailable
from taoroute.models import SubnetPool
from taoroute.storage import Storage
from taoroute.subtensor_client import SubtensorClient


class FakeChain(SubtensorClient):
    """A client with a settable block and pools, and no network access."""

    def __init__(self, storage):
        super().__init__(storage=storage)
        self.block = 1000
        self.online = True
        self.validators = {}  # By netuid. None means they cannot be read.
        self.pools = [
            SubnetPool(netuid=1, name="Apex", alphaPrice=0.02, liquidityTao=1000.0),
            SubnetPool(netuid=64, name="Chutes", alphaPrice=0.05, liquidityTao=2000.0),
        ]

    async def _rpc_batch(self, network, calls, timeout=8.0):
        raise RuntimeError("offline")

    async def get_current_block(self, network="testnet"):
        self._connected[network] = self.online
        return self.block

    async def _fetch_live_pools_rpc(self, network, only=None):
        return [p for p in self.pools if only is None or p.netuid in only] if self.online else []

    async def _all_validators(self, network, netuid):
        if self.validators is None:
            raise ChainUnavailable("offline")
        return self.validators.get(netuid, [])

    async def get_pools(self, network="finney", max_age=15.0):
        self._cache_pools.clear()
        return await super().get_pools(network, max_age)


@pytest.fixture(autouse=True)
def wallets(tmp_path, monkeypatch):
    root = tmp_path / "wallets"
    monkeypatch.setattr(keystore, "wallets_root", lambda: root)
    return root


@pytest.fixture
def storage(tmp_path):
    return Storage(tmp_path / "test.db")


@pytest.fixture
def chain(storage):
    return FakeChain(storage)


@pytest.fixture
def engine(chain, storage):
    return ExecutionEngine(chain, storage)
