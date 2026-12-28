import asyncio

import pytest

from taoroute.engine import SLIPPAGE_RETRY_BLOCKS
from taoroute.errors import ChainUnavailable, InvalidOrder, MainnetLocked, SlippageExceeded
from taoroute.models import RebalanceExecuteRequest, TargetWeight, TwapRequest, WatcherCreate

run = asyncio.run


def order(**changes):
    return TwapRequest(**{"netuid": 1, "amountTao": 10, "slices": 3, "intervalBlocks": 10, "dryRun": False, **changes})


def watcher(**changes):
    base = {"kind": "take-profit", "netuid": 1, "targetPrice": 0.01, "amountTao": 1, "dryRun": False}
    return WatcherCreate(**{**base, **changes})


def test_slices_wait_for_the_interval(engine, chain, storage):
    job = run(engine.submit_twap(order()))
    filled = []
    for chain.block in (1000, 1000, 1009, 1010, 1019, 1020):
        run(engine._tick_jobs())
        filled.append(len(storage.get_job(job.id).log))
    assert filled == [1, 1, 1, 2, 2, 3]
    assert storage.get_job(job.id).status == "completed"


def test_only_a_real_wallet_shows_a_transaction_hash(engine, chain, storage):
    job = run(engine.submit_twap(order(slices=1, amountTao=1)))
    run(engine._tick_jobs())
    assert [s.hash for s in storage.get_job(job.id).log] == [None]
    # Older versions made one up for the sandbox and saved it.
    with storage._connect() as conn:
        conn.execute("UPDATE job_slices SET tx_hash = '0xabc'")
    assert storage.get_job(job.id).log[0].hash is None
    with storage._connect() as conn:
        conn.execute("UPDATE jobs SET wallet_key = 'local:main'")
    assert storage.get_job(job.id).log[0].hash == "0xabc"


def test_sandbox_stake_on_a_closed_subnet_is_kept_apart(chain):
    chain._save_sandbox(400.0, {1: 50.0, 64: 0.35})
    chain.pools[1].stakingOpen = False
    wallet = run(chain.get_wallet("testnet"))
    assert (wallet.stakedByNetuid, wallet.stakedTao, wallet.otherStakedTao) == ({1: 50.0}, 50.0, 0.35)
    # Not knowing which are open must not hide anything, and it comes back once the subnet opens.
    chain.online = False
    assert run(chain.get_wallet("testnet")).stakedByNetuid == {1: 50.0, 64: 0.35}
    chain.online = True
    chain.pools[1].stakingOpen = True
    assert run(chain.get_wallet("testnet")).stakedByNetuid == {1: 50.0, 64: 0.35}


def test_jobs_hold_without_live_data_and_resume_after(engine, chain, storage):
    job = run(engine.submit_twap(order()))
    chain.online = False
    with_offline = engine._tick_jobs()
    run(with_offline)
    assert storage.get_job(job.id).status == "running" and not storage.get_job(job.id).log
    chain.online = True
    run(engine._tick_jobs())
    assert len(storage.get_job(job.id).log) == 1


def test_watchers_ignore_sample_prices(engine, chain, storage):
    # The sample price for SN1 (0.0187) is above this target; the live price is below it.
    chain.pools[0].alphaPrice = 0.001
    w = run(engine.create_watcher(watcher()))
    chain.online = False
    run(engine._tick_watchers())
    assert storage.list_watchers()[0].status == "watching" and not storage.list_jobs()
    chain.online = True
    chain.pools[0].alphaPrice = 0.012
    run(engine._tick_watchers())
    assert storage.list_watchers()[0].id == w.id and storage.list_watchers()[0].status == "triggered"
    assert len(storage.list_jobs()) == 1


def test_new_orders_need_live_prices_and_a_real_subnet(engine, chain):
    with pytest.raises(InvalidOrder):
        run(engine.submit_twap(order(netuid=999)))
    chain.online = False
    with pytest.raises(ChainUnavailable):
        run(engine.submit_twap(order()))


def test_live_mainnet_is_refused_everywhere(engine, chain, storage):
    chain._wallet_mode = "local"
    with pytest.raises(MainnetLocked):
        run(engine.submit_twap(order(network="finney")))
    with pytest.raises(MainnetLocked):
        run(engine.create_watcher(watcher(network="finney")))
    with pytest.raises(MainnetLocked):
        run(engine.submit_rebalance(RebalanceExecuteRequest(network="finney", targets=[TargetWeight(netuid=1, pct=100)], dryRun=False)))
    with pytest.raises(MainnetLocked):
        chain._signing_mnemonic("finney", "main")
    assert run(engine.submit_twap(order(network="finney", dryRun=True))).status == "dry-run"


def test_a_mainnet_job_already_in_the_database_is_paused(engine, chain, storage, monkeypatch):
    chain._wallet_mode = "local"
    monkeypatch.setenv("LEXEME_ALLOW_MAINNET", "1")
    job = run(engine.submit_twap(order(network="finney")))
    monkeypatch.delenv("LEXEME_ALLOW_MAINNET")
    run(engine._tick_jobs())
    saved = storage.get_job(job.id)
    assert saved.status == "paused" and not saved.log and "dry-run only" in saved.pauseReason


def test_slippage_rejections_are_retried_then_paused(engine, chain, storage, monkeypatch):
    calls = []

    async def reject(**kwargs):
        calls.append(kwargs)
        raise SlippageExceeded("moved")

    monkeypatch.setattr(chain, "execute_stake_slice", reject)
    job = run(engine.submit_twap(order()))
    run(engine._tick_jobs())
    run(engine._tick_jobs())
    assert len(calls) == 1 and storage.get_job(job.id).status == "running"
    for _ in range(2):
        chain.block += SLIPPAGE_RETRY_BLOCKS
        run(engine._tick_jobs())
    assert len(calls) == 3 and storage.get_job(job.id).status == "paused"


def test_abort_during_the_last_slice_stands(engine, chain, storage, monkeypatch):
    job = run(engine.submit_twap(order(slices=1, amountTao=1)))

    async def abort_mid_flight(**kwargs):
        storage.update_job_status(job.id, "aborted")
        return "0xabc", chain.block

    monkeypatch.setattr(chain, "execute_stake_slice", abort_mid_flight)
    run(engine._tick_jobs())
    assert storage.get_job(job.id).status == "aborted" and len(storage.get_job(job.id).log) == 1


def test_rebalance_slices_stay_under_the_cap(engine, chain):
    chain._save_sandbox(500.0, {1: 100.0})
    req = RebalanceExecuteRequest(targets=[TargetWeight(netuid=1, pct=50), TargetWeight(netuid=64, pct=50)])
    job = run(engine.submit_rebalance(req))
    assert job.log and all(s.slippagePct <= req.maxSlippagePct for s in job.log)


@pytest.mark.parametrize("staked, reason", [({}, "nothing staked"), ({1: 50.0, 64: 50.0}, "already matches")])
def test_a_rebalance_with_nothing_to_move_is_refused(engine, chain, storage, staked, reason):
    chain._save_sandbox(500.0, staked)
    req = RebalanceExecuteRequest(targets=[TargetWeight(netuid=1, pct=50), TargetWeight(netuid=64, pct=50)], dryRun=False)
    with pytest.raises(InvalidOrder, match=reason):
        run(engine.submit_rebalance(req))
    assert storage.list_jobs() == []


def test_ids_are_never_reused(engine, storage):
    ids = [run(engine.create_watcher(watcher())).id for _ in range(3)]
    storage.delete_watcher(ids[0])
    storage.delete_watcher(ids[2])
    ids.append(run(engine.create_watcher(watcher())).id)
    assert ids == ["W-120", "W-121", "W-122", "W-123"]
    first = run(engine.submit_twap(order())).id
    storage.clear_all(wallet_key="sandbox")
    assert (first, run(engine.submit_twap(order())).id) == ("J-2050", "J-2051")
