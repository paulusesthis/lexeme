"""A dry run with a real wallet on testnet says whether the wallet could really carry it out. It never sends."""

import asyncio

import pytest
from substrateinterface import Keypair

from taoroute import keystore
from taoroute.errors import WalletError
from taoroute.models import RebalanceExecuteRequest, TargetWeight, TwapRequest, ValidatorChangeRequest, WatcherCreate
from taoroute.subtensor_client import RAO, StakePosition

run = asyncio.run
PASSPHRASE = "correct horse battery"


@pytest.fixture
def wallet(chain, monkeypatch):
    """A new encrypted wallet, unlocked, with 10 TAO free and 100 Alpha (2 TAO) on SN1."""
    mnemonic = Keypair.generate_mnemonic()
    pair = Keypair.create_from_mnemonic(mnemonic, ss58_format=42)
    keystore.save_new_key("w", mnemonic, pair.ss58_address, pair.public_key, PASSPHRASE)
    chain.select_wallet("local", "w")
    chain.unlock_wallet("w", PASSPHRASE)
    chain.free = 10.0

    async def free(network, address):
        return chain.free

    async def positions(network, address, max_age=10.0):
        return [StakePosition("0x" + "aa" * 32, 1, 100 * RAO)]

    async def never(**k):
        raise AssertionError("a dry run sent something")

    monkeypatch.setattr(chain, "get_live_free_tao", free)
    monkeypatch.setattr(chain, "get_stake_positions", positions)
    monkeypatch.setattr(chain, "execute_stake_slice", never)
    return chain


def dry(engine, **changes):
    job = run(engine.submit_twap(TwapRequest(**{"netuid": 1, "amountTao": 5, "dryRun": True, **changes})))
    run(engine._tick_jobs())
    assert job.status == "dry-run" and job.log, "the slices are shown either way"
    return job.pauseReason


def test_it_passes_when_the_wallet_could_do_it(engine, wallet):
    assert dry(engine) is None
    assert dry(engine, direction="unstake", amountTao=2) is None


def test_it_says_when_there_is_too_little(engine, wallet):
    assert "10.0000 TAO free" in dry(engine, amountTao=50)
    assert "network fees" in dry(engine, amountTao=10), "nothing would be left for the fees"
    assert "that much staked" in dry(engine, direction="unstake", amountTao=3)
    assert "no stake on SN64" in dry(engine, direction="unstake", netuid=64)
    wallet.free = None
    assert "could not be read" in dry(engine)


def test_it_checks_the_key(engine, wallet, monkeypatch):
    wallet._unlocked["w"] = Keypair.generate_mnemonic()
    assert "different address" in dry(engine)
    wallet._unlocked["w"] = "not a key"
    assert "could not be opened" in dry(engine)
    wallet._unlocked.clear()
    assert dry(engine) is None, "only the backend knows whether it has the key open"
    engine._running = True
    assert "locked" in dry(engine)


def test_a_rebalance_is_checked_too(engine, wallet, monkeypatch):
    async def book(network):
        return type("W", (), {"balancesLive": True, "stakedByNetuid": {1: 20.0}})()

    monkeypatch.setattr(wallet, "get_wallet", book)
    req = RebalanceExecuteRequest(targets=[TargetWeight(netuid=64, pct=100)], dryRun=True)
    assert "that much staked" in run(engine.submit_rebalance(req)).pauseReason


def test_the_sandbox_and_mainnet_are_left_alone(engine, wallet):
    wallet._unlocked.clear()
    engine._running = True
    assert dry(engine, network="finney") is None
    wallet.select_wallet("sandbox")
    assert dry(engine, amountTao=5000) is None


def test_mainnet_is_checked_once_it_is_allowed(engine, wallet, monkeypatch):
    assert run(wallet.get_status("finney")).mode == "Dry-Run", "locked unless allowed"
    monkeypatch.setenv("LEXEME_ALLOW_MAINNET", "1")
    assert run(wallet.get_status("finney")).mode == "Live"
    assert dry(engine, network="finney") is None
    assert "TAO free" in dry(engine, network="finney", amountTao=50)
    monkeypatch.setenv("LEXEME_PUBLIC_DEMO", "1")
    assert run(wallet.get_status("finney")).mode == "Dry-Run", "the hosted demo never trades"


def test_mainnet_refuses_an_unencrypted_key_before_placing_anything(engine, wallet, storage, monkeypatch):
    monkeypatch.setenv("LEXEME_ALLOW_MAINNET", "1")
    monkeypatch.setattr(keystore, "key_format", lambda name: "plaintext")
    live = dict(network="finney", netuid=1, dryRun=False)
    with pytest.raises(WalletError, match="Encrypt this key"):
        run(engine.submit_twap(TwapRequest(**live, amountTao=1)))
    with pytest.raises(WalletError, match="Encrypt this key"):
        run(engine.create_watcher(WatcherCreate(**live, amountTao=1, kind="limit-stake", targetPrice=0.01)))
    with pytest.raises(WalletError, match="Encrypt this key"):
        run(engine.submit_validator_change(ValidatorChangeRequest(**live)))
    assert not storage.list_jobs() and not storage.list_watchers()
    assert "Encrypt this key" in dry(engine, network="finney")
    assert run(engine.submit_twap(TwapRequest(netuid=1, amountTao=1, dryRun=False))).status == "running", "testnet still takes it"
