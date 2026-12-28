"""Orders that are interrupted, oversized, split across validators, or placed while something else changes."""

import asyncio
import time

import pytest

from taoroute.config import DEMO_MAX_ACTIVE, MAX_SLICES
from taoroute.errors import InvalidOrder, SlippageExceeded, WalletSwitched
from taoroute.models import LocalWalletInfo, RebalanceExecuteRequest, TargetWeight, TwapRequest, WatcherCreate
from taoroute.sdk import Router
from taoroute.subtensor_client import MARKET_STATS_TTL, RAO, StakePosition, compound_pct, split_sale

run = asyncio.run
A, B = "0x" + "aa" * 32, "0x" + "bb" * 32


def order(**changes):
    return TwapRequest(**{"netuid": 1, "amountTao": 1, "slices": 1, "intervalBlocks": 1, "dryRun": False, **changes})


@pytest.fixture
def local(chain, monkeypatch):
    """A local wallet with a pretend chain behind it: a real constant-product pool and stake per validator."""
    chain._wallet_mode, chain._selected_wallet_name = "local", "main"
    monkeypatch.setattr(chain, "address_of", lambda name: "5Test")
    chain.stake = {(A, 1): 5000 * RAO}
    chain.recovery, chain.sent = 0.0, []

    async def positions(network, address, max_age=10.0):
        return [StakePosition(h, n, a) for (h, n), a in chain.stake.items() if a > 0]

    async def execute(**k):
        if k["wallet_key"] != chain.wallet_key:
            raise WalletSwitched("switched")
        chain.sent.append(k)
        if k["sale"]:
            hotkey, alpha = k["sale"]
            origin = k["from_netuid"] or k["netuid"]
            assert chain.stake[(hotkey, origin)] >= alpha, "sold more than the validator holds"
            chain.stake[(hotkey, origin)] -= alpha
            pool = next(p for p in chain.pools if p.netuid == origin)
            tao, reserve = pool.liquidityTao, pool.liquidityTao / pool.alphaPrice
            left = tao * reserve / (reserve + alpha / RAO)
            left += (tao - left) * chain.recovery
            pool.liquidityTao, pool.alphaPrice = left, left**2 / (tao * reserve)
        return "0xabc", chain.block

    monkeypatch.setattr(chain, "get_stake_positions", positions)
    monkeypatch.setattr(chain, "execute_stake_slice", execute)
    return chain


def finish(engine, chain, storage, job, ticks=400):
    for _ in range(ticks):
        if storage.get_job(job.id).status != "running":
            break
        run(engine._tick_jobs())
        chain.block += 1
    return storage.get_job(job.id)


def test_a_slice_cut_off_by_a_crash_is_not_sent_again(engine, local, storage, monkeypatch):
    job = run(engine.submit_twap(order()))
    sent = []

    async def crash(**k):
        sent.append(k)
        raise asyncio.CancelledError

    monkeypatch.setattr(local, "execute_stake_slice", crash)
    with pytest.raises(asyncio.CancelledError):
        run(engine._tick_jobs())
    for _ in range(3):
        run(engine._tick_jobs())
    saved = storage.get_job(job.id)
    assert len(sent) == 1 and saved.status == "paused" and "may have gone through" in saved.pauseReason
    # Once the user has checked and resumed, it carries on.
    storage.update_job_status(job.id, "running")
    with pytest.raises(asyncio.CancelledError):
        run(engine._tick_jobs())
    assert len(sent) == 2


def test_stopping_waits_for_the_slice_being_sent(engine, local, storage, monkeypatch):
    async def scenario():
        job = await engine.submit_twap(order(slices=2))
        started = asyncio.Event()

        async def slow(**k):
            started.set()
            await asyncio.sleep(0.2)
            return "0xabc", local.block

        monkeypatch.setattr(local, "execute_stake_slice", slow)
        engine.start()
        await started.wait()
        await engine.stop()
        return storage.get_job(job.id)

    saved = run(scenario())
    assert len(saved.log) == 1 and saved.inFlight == 0 and saved.status == "running"


def test_a_real_slice_is_sent_a_block_ahead_so_it_lands_on_time(engine, local, storage, monkeypatch):
    sent = []

    async def execute(**k):
        sent.append(local.block)
        return "0xabc", local.block + 1  # The soonest the chain can take it

    monkeypatch.setattr(local, "execute_stake_slice", execute)
    job = run(engine.submit_twap(order(slices=3, intervalBlocks=5)))
    start = local.block
    for local.block in range(start, start + 12):
        run(engine._tick_jobs())
    assert [at - start for at in sent] == [0, 5, 10]
    assert [s.block - start for s in storage.get_job(job.id).log] == [1, 6, 11]


def test_the_first_slice_does_not_wait_for_the_next_check(engine, chain, storage):
    async def scenario():
        engine.start()
        await asyncio.sleep(0.05)  # The loop has looked, found nothing, and is now waiting
        job = await engine.submit_twap(order(slices=2))
        for _ in range(100):
            if storage.get_job(job.id).log:
                break
            await asyncio.sleep(0.01)
        filled = len(storage.get_job(job.id).log)
        await engine.stop()
        return filled

    assert run(scenario()) == 1


def test_24h_changes_show_without_waiting_for_yields(chain, monkeypatch):
    async def scenario():
        yields = asyncio.Event()

        async def prices(network):
            return {1: {"price24hAgo": 0.01}}

        async def slow(network):
            await yields.wait()
            return {1: {"netApy": 40.0, "rawApy": 50.0}}

        monkeypatch.setattr(chain, "_fetch_prices_24h_ago", prices)
        monkeypatch.setattr(chain, "_fetch_yields", slow)
        chain.refresh_market_stats_soon("testnet")
        await asyncio.sleep(0.01)
        early = (await chain.get_pools("testnet"))[0]
        yields.set()
        await chain._stats_tasks["testnet"]
        return early, (await chain.get_pools("testnet"))[0]

    early, late = run(scenario())
    assert (early.change24h, early.netApy) == (100.0, None)
    assert (late.change24h, late.netApy) == (100.0, 40.0)


def test_pages_asking_at_once_share_one_read(chain, monkeypatch):
    reads, real = [], chain._fetch_live_pools_rpc

    async def counted(network, only=None):
        reads.append(network)
        await asyncio.sleep(0.01)
        return await real(network, only)

    async def scenario():
        return await asyncio.gather(*(chain.get_pools("testnet") for _ in range(4)))

    monkeypatch.setattr(chain, "_fetch_live_pools_rpc", counted)
    answers = run(scenario())
    assert reads == ["testnet"] and all(a == answers[0] for a in answers)


def test_a_rejected_slice_is_not_mistaken_for_a_crash(engine, local, storage, monkeypatch):
    job = run(engine.submit_twap(order()))

    async def reject(**k):
        raise SlippageExceeded("moved")

    monkeypatch.setattr(local, "execute_stake_slice", reject)
    run(engine._tick_jobs())
    assert storage.get_job(job.id).inFlight == 0 and storage.get_job(job.id).status == "running"


def test_switching_wallets_mid_slice_sends_nothing(engine, local, storage, monkeypatch):
    job = run(engine.submit_twap(order()))
    real = local.get_live_pools

    async def switch(*a, **k):
        local._selected_wallet_name = "other"
        return await real(*a, **k)

    monkeypatch.setattr(local, "get_live_pools", switch)
    run(engine._tick_jobs())
    saved = storage.get_job(job.id)
    assert not local.sent and not saved.log and saved.status == "running" and saved.inFlight == 0
    # An order being placed at that moment is refused rather than given to the wrong wallet.
    local._selected_wallet_name = "main"
    with pytest.raises(WalletSwitched):
        run(engine.submit_twap(order()))


def test_the_client_itself_refuses_another_wallets_slice(chain):
    chain._wallet_mode, chain._selected_wallet_name = "local", "b"
    with pytest.raises(WalletSwitched):
        run(chain.execute_stake_slice("testnet", "stake", 1, 1.0, 0.5, False, wallet_key="local:a"))


@pytest.mark.parametrize("recovery", [0.0, 0.5, 1.0])
def test_unstaking_everything_sells_everything(engine, local, storage, recovery):
    local.recovery = recovery
    job = run(engine.submit_twap(order(direction="unstake", amountTao=100, slices=None)))
    saved = finish(engine, local, storage, job)
    assert saved.status == "completed", saved.pauseReason
    assert job.totalSlices > 10 and sum(local.stake.values()) == 0


def test_stake_split_across_validators_can_all_be_sold(engine, local, storage):
    local.stake = {(A, 1): 2500 * RAO, (B, 1): 2400 * RAO, ("0xdust", 1): 1000}
    job = run(engine.submit_twap(order(direction="unstake", amountTao=98)))
    assert finish(engine, local, storage, job).status == "paused", "one slice each is far over the cap"
    job = run(engine.submit_twap(order(direction="unstake", amountTao=98, slices=None)))
    assert finish(engine, local, storage, job).status == "completed"
    assert {k: v for k, v in local.stake.items() if v} == {("0xdust", 1): 1000}


def test_rebalance_sells_from_each_validator(engine, local, storage, monkeypatch):
    local.stake = {(A, 1): 300 * RAO, (B, 1): 200 * RAO}  # 10 TAO in SN1

    async def wallet(network="testnet"):
        base = type("W", (), {"balancesLive": True, "stakedByNetuid": {1: 10.0}})
        return base()

    monkeypatch.setattr(local, "get_wallet", wallet)
    req = RebalanceExecuteRequest(targets=[TargetWeight(netuid=64, pct=100)], intervalBlocks=1, dryRun=False)
    job = run(engine.submit_rebalance(req))
    assert finish(engine, local, storage, job).status == "completed"
    assert sum(local.stake.values()) == 0 and all(k["to_netuid"] == 64 for k in local.sent)


def test_selling_more_than_is_staked_is_refused_up_front(engine, local):
    with pytest.raises(InvalidOrder, match="that much"):
        run(engine.submit_twap(order(direction="unstake", amountTao=150)))
    with pytest.raises(InvalidOrder, match="no stake"):
        run(engine.submit_twap(order(direction="unstake", netuid=64)))


def test_split_sale_adds_up():
    held = [StakePosition(A, 1, 1001), StakePosition(B, 1, 500)]
    for amount in (1, 999, 1001, 1200, 1501):
        sales = split_sale(held, amount, 100)
        assert sum(a for _, a in sales) == amount and max(a for _, a in sales) <= 101
        assert sum(a for h, a in sales if h == B) == max(0, amount - 1001)


def test_oversized_orders_are_refused_quickly(engine, storage):
    with pytest.raises(InvalidOrder, match="limit is 2,000"):
        run(engine.submit_twap(order(amountTao=20_000_000, slices=None, dryRun=True)))
    with pytest.raises(InvalidOrder):
        run(engine.create_watcher(WatcherCreate(kind="limit-stake", netuid=1, targetPrice=0.01, amountTao=20_000_000)))
    with pytest.raises(ValueError):
        order(amountTao=1e12)
    assert not storage.list_jobs() and MAX_SLICES == 2000


def test_a_demo_visitor_cannot_fill_the_server(engine, chain, storage, monkeypatch):
    monkeypatch.setenv("LEXEME_PUBLIC_DEMO", "1")
    for _ in range(60):
        run(engine.submit_twap(order(dryRun=True)))
    assert len(storage.list_jobs()) == 51
    for _ in range(DEMO_MAX_ACTIVE):
        run(engine.submit_twap(order()))
    with pytest.raises(InvalidOrder, match="full"):
        run(engine.submit_twap(order()))


def test_the_sandbox_cannot_spend_what_it_does_not_have(engine, chain, storage):
    job = run(engine.submit_twap(order(amountTao=600, slices=1, autoPause=False)))
    run(engine._tick_jobs())
    assert storage.get_job(job.id).status == "paused" and chain._load_sandbox() == (500.0, {})
    job = run(engine.submit_twap(order(direction="unstake")))
    run(engine._tick_jobs())
    assert storage.get_job(job.id).status == "paused" and chain._load_sandbox() == (500.0, {})


def test_failed_refresh_keeps_the_last_good_stats(chain, monkeypatch):
    reads = []

    async def good_yields(_n):
        reads.append(1)
        return {1: {"netApy": 40.0, "rawApy": 50.0}}

    async def good_prices(_n):
        return {1: {"price24hAgo": 0.016}}

    async def down(_n):
        raise RuntimeError("down")

    monkeypatch.setattr(chain, "_fetch_yields", good_yields)
    monkeypatch.setattr(chain, "_fetch_prices_24h_ago", good_prices)
    run(chain.refresh_market_stats("testnet"))
    monkeypatch.setattr(chain, "_fetch_prices_24h_ago", down)
    fetched, prices = chain._stats_parts[("testnet", "prices")]
    chain._stats_parts[("testnet", "prices")] = (fetched - MARKET_STATS_TTL, prices)
    run(chain.refresh_market_stats("testnet"))
    stamp, stats = chain._cache_stats["testnet"]
    assert stats[1] == {"netApy": 40.0, "rawApy": 50.0, "price24hAgo": 0.016}
    age = time.time() - stamp
    assert MARKET_STATS_TTL - 60 < age < MARKET_STATS_TTL, "should retry within seconds"
    assert len(reads) == 1, "the half that worked should not be read again"


def test_absurd_yields_are_blank():
    assert compound_pct(0.11, 7280) is None and compound_pct(0.01, 7280) is None
    assert compound_pct(0.0001, 7280) == 107.1


def test_router_survives_repeated_calls(monkeypatch):
    router = Router(wallet="sandbox")

    async def contend(_network, calls, timeout=8.0):
        async with router.client._get_lock("testnet"):
            await asyncio.sleep(0.01)
        raise RuntimeError("offline")

    monkeypatch.setattr(router.client, "_rpc_batch", contend)

    async def crowd():
        return await asyncio.gather(*(contend("testnet", []) for _ in range(3)), return_exceptions=True)

    for _ in range(3):
        router.client._cache_pools.clear()
        router.client._cache_block.clear()
        assert router.pools()
        # Waiting on a lock ties it to a loop, which is what broke the second call.
        assert [str(e) for e in router._run(crowd())] == ["offline"] * 3
