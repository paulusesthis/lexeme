"""The sandbox trades play money on mainnet prices too. It must never become a real order."""

import asyncio

import pytest

from taoroute.errors import WalletSwitched
from taoroute.models import RebalanceExecuteRequest, TargetWeight, TwapRequest, ValidatorChangeRequest, WatcherCreate

run = asyncio.run


def order(**changes):
    return TwapRequest(**{"network": "finney", "netuid": 1, "amountTao": 10, "dryRun": False, **changes})


@pytest.fixture(autouse=True)
def nothing_is_signed(chain, monkeypatch):
    def refuse(*a, **k):
        raise AssertionError("the sandbox signed something")

    monkeypatch.setattr(chain, "_submit_onchain_sync", refuse)
    monkeypatch.setattr(chain, "_signing_mnemonic", refuse)


def settle(engine, chain, storage, job):
    while storage.get_job(job.id).status == "running":
        run(engine._tick_jobs())
        chain.block += 50
    return storage.get_job(job.id)


def book(chain, network):
    wallet = run(chain.get_wallet(network))
    # Slices are kept to 4 decimals, so three of them can be a hair short of the whole.
    return round(wallet.freeTao, 2), {n: round(tao, 2) for n, tao in wallet.stakedByNetuid.items() if tao > 0.001}


@pytest.mark.parametrize("allowed", ["", "1"])
def test_orders_fill_with_play_money(engine, chain, storage, monkeypatch, allowed):
    monkeypatch.setenv("LEXEME_ALLOW_MAINNET", allowed)
    filled = settle(engine, chain, storage, run(engine.submit_twap(order())))
    assert filled.status == "completed" and all(s.hash is None for s in filled.log)
    assert book(chain, "finney") == (490.0, {1: 10.0})
    assert book(chain, "testnet") == (500.0, {}), "each network has its own play money"

    move = RebalanceExecuteRequest(network="finney", targets=[TargetWeight(netuid=64, pct=100)], dryRun=False)
    settle(engine, chain, storage, run(engine.submit_rebalance(move)))
    assert book(chain, "finney") == (490.0, {64: 10.0})
    settle(engine, chain, storage, run(engine.submit_twap(order(netuid=64, direction="unstake"))))
    assert book(chain, "finney") == (500.0, {})


def test_topping_up_and_starting_over(engine, chain):
    chain.topup_sandbox(100, "finney")
    assert (book(chain, "finney")[0], book(chain, "testnet")[0]) == (600, 500)
    chain.topup_sandbox(50)
    chain.reset_sandbox()
    assert (book(chain, "finney")[0], book(chain, "testnet")[0]) == (500, 500)


def test_an_order_meant_for_the_sandbox_is_refused_once_a_real_wallet_is_selected(engine, chain, storage, monkeypatch):
    monkeypatch.setenv("LEXEME_ALLOW_MAINNET", "1")
    chain._wallet_mode, chain._selected_wallet_name = "local", "main"
    meant = dict(network="finney", dryRun=False, wallet="sandbox")
    for place in (
        lambda: engine.submit_twap(order(wallet="sandbox")),
        lambda: engine.submit_rebalance(RebalanceExecuteRequest(targets=[TargetWeight(netuid=1, pct=100)], **meant)),
        lambda: engine.submit_validator_change(ValidatorChangeRequest(netuid=1, **meant)),
        lambda: engine.create_watcher(WatcherCreate(kind="limit-stake", netuid=1, targetPrice=0.01, amountTao=1, **meant)),
        lambda: engine.submit_twap(order(wallet="local:other")),
    ):
        with pytest.raises(WalletSwitched):
            run(place())
    assert not storage.list_jobs() and not storage.list_watchers()
    assert run(engine.submit_twap(order(wallet="local:main"))).status == "running"
    chain._wallet_mode = "sandbox"
    with pytest.raises(WalletSwitched):
        run(engine.submit_twap(order(wallet="local:main")))


def test_a_visitor_of_the_demo_is_in_the_sandbox(engine, chain, monkeypatch):
    with chain.acting_for("sandbox:abc"):
        assert run(engine.submit_twap(order(wallet="sandbox"))).status == "running"


def test_a_watcher_keeps_waiting_if_the_wallet_changes_as_it_fires(engine, chain, storage, monkeypatch):
    watcher = run(engine.create_watcher(WatcherCreate(network="finney", kind="limit-stake", netuid=1, targetPrice=1.0, amountTao=1, dryRun=False)))

    async def switch(w):
        chain._wallet_mode = "local"

    monkeypatch.setattr(engine, "_still_available", switch)
    run(engine._tick_watchers())
    chain._wallet_mode = "sandbox"
    assert not storage.list_jobs()
    assert next(w for w in storage.list_watchers() if w.id == watcher.id).status == "watching"
