"""Orders that only trade while the price stays within a limit, and give up when their time runs out."""

import asyncio
import math
import sqlite3

import pytest

from taoroute.amm import price_after
from taoroute.errors import InvalidOrder
from taoroute.models import JobSlice, SubnetPool, TwapRequest
from taoroute.storage import Storage
from taoroute.subtensor_client import RAO, StakePosition, build_stake_call

run = asyncio.run
A = "0x" + "aa" * 32


def order(**changes):
    base = {"netuid": 1, "amountTao": 65, "intervalBlocks": 1, "dryRun": False, "priceLimitPct": 3.0, "expireBlocks": 100}
    return TwapRequest(**{**base, **changes})


def ticks(engine, chain, storage, job, count):
    for _ in range(count):
        run(engine._tick_jobs())
        chain.block += 1
    return storage.get_job(job.id)


@pytest.mark.parametrize("direction", ["stake", "unstake"])
def test_slices_stop_at_the_limit_and_resume_when_the_price_returns(engine, chain, storage, direction):
    chain._save_sandbox(500.0, {1: 100.0})
    sign = 1 if direction == "stake" else -1
    job = run(engine.submit_twap(order(direction=direction)))
    assert job.priceLimit == pytest.approx(0.02 * (1 + sign * 0.03)) and job.expiresAtBlock == 1100
    saved = ticks(engine, chain, storage, job, 20)
    sent = len(saved.log)
    assert 0 < sent < saved.totalSlices and saved.status == "running" and saved.waitingForPrice
    # As many as fit: these did not pass the limit, and one more would have.
    size = job.amountTao / job.totalSlices
    moves = [price_after(0.02, 1000, size * n, direction) * sign for n in (sent, sent + 1)]
    assert moves[0] <= job.priceLimit * sign < moves[1]
    # Every slice paid a worse price than the one before, because the sandbox order moves its own price.
    prices = [s.fillPrice * sign for s in saved.log]
    assert prices == sorted(prices) and prices[0] < prices[-1]

    chain.pools[0].alphaPrice *= 1 - sign * 0.02
    saved = ticks(engine, chain, storage, job, 20)
    assert sent < len(saved.log) < saved.totalSlices and saved.waitingForPrice
    chain.pools[0].alphaPrice *= 1 - sign * 0.2
    saved = ticks(engine, chain, storage, job, 20)
    assert saved.status == "completed" and len(saved.log) == saved.totalSlices and not saved.waitingForPrice


def test_when_time_runs_out_the_rest_is_kept(engine, chain, storage):
    job = run(engine.submit_twap(order()))
    sent = len(ticks(engine, chain, storage, job, 50).log)
    chain.block = 1099
    assert ticks(engine, chain, storage, job, 1).status == "running"
    saved = ticks(engine, chain, storage, job, 5)
    assert saved.status == "expired" and len(saved.log) == sent and not saved.waitingForPrice
    free, staked = chain._load_sandbox()
    assert staked[1] == pytest.approx(65 * sent / job.totalSlices, abs=0.01) and free == pytest.approx(500 - staked[1])


def test_when_time_runs_out_the_rest_can_be_sent(engine, chain, storage):
    job = run(engine.submit_twap(order(onExpiry="send")))
    assert ticks(engine, chain, storage, job, 100).waitingForPrice
    assert ticks(engine, chain, storage, job, 30).status == "completed"


def test_pausing_while_waiting_holds_and_an_abort_stands(engine, chain, storage):
    job = run(engine.submit_twap(order()))
    sent = len(ticks(engine, chain, storage, job, 20).log)
    storage.update_job_status(job.id, "paused")
    chain.pools[0].alphaPrice *= 0.5
    saved = ticks(engine, chain, storage, job, 200)
    assert saved.status == "paused" and len(saved.log) == sent and not saved.waitingForPrice
    storage.update_job_status(job.id, "aborted")
    assert ticks(engine, chain, storage, job, 5).status == "aborted"


def test_the_price_is_read_once_per_block_while_waiting(engine, chain, storage, monkeypatch):
    job = run(engine.submit_twap(order()))
    ticks(engine, chain, storage, job, 20)
    reads, real = [], chain.get_live_pools

    async def counted(*a, **k):
        reads.append(chain.block)
        return await real(*a, **k)

    monkeypatch.setattr(chain, "get_live_pools", counted)
    for _ in range(5):
        run(engine._tick_jobs())
    assert len(reads) == 1


def test_a_dry_run_shows_only_what_would_go_out_now(engine):
    job = run(engine.submit_twap(order(dryRun=True)))
    assert job.status == "dry-run" and 0 < len(job.log) < job.totalSlices
    assert price_after(0.02, 1000, sum(s.amountTao for s in job.log), "stake") <= job.priceLimit * 1.0001


@pytest.mark.parametrize("limit", [0.1, 1, 3, 20])
def test_the_first_slice_always_fits_unless_the_slices_were_chosen(engine, limit):
    assert run(engine.submit_twap(order(amountTao=20, priceLimitPct=limit, dryRun=True))).log
    with pytest.raises(InvalidOrder, match="One slice alone"):
        run(engine.submit_twap(order(amountTao=200, slices=1, priceLimitPct=limit)))


def test_the_chain_is_given_the_tighter_of_both_limits():
    def call(direction, limit):
        name, params = build_stake_call(
            direction=direction, netuid=1, amount_tao=1.0, max_slippage_pct=0.5, alpha_price=0.02,
            positions=[StakePosition(A, 1, 10**15)], from_netuid=None, to_netuid=None, to_alpha_price=0.0,
            resolve_hotkey=lambda n: A, price_limit=limit,
        )
        return params["limit_price"]

    cap = 0.995**2
    assert call("stake", 0.0201) == math.floor(0.0201 * RAO)
    assert call("stake", 0.03) == call("stake", None) == math.floor(0.02 / cap * RAO)
    assert call("unstake", 0.0199) == math.ceil(0.0199 * RAO)
    assert call("unstake", 0.01) == call("unstake", None) == math.ceil(0.02 * cap * RAO)


def test_a_real_order_passes_its_limit_on_until_it_expires(engine, chain, storage, monkeypatch):
    chain._wallet_mode, chain._selected_wallet_name = "local", "main"
    sent = []

    async def execute(**k):
        sent.append(k["price_limit"])
        return "0xabc", chain.block

    monkeypatch.setattr(chain, "execute_stake_slice", execute)
    job = run(engine.submit_twap(order(amountTao=10, slices=3, intervalBlocks=60, onExpiry="send")))
    ticks(engine, chain, storage, job, 130)
    assert sent == [job.priceLimit, job.priceLimit, None]


def test_orders_saved_before_price_limits_still_run(tmp_path, chain):
    path = tmp_path / "old.db"
    new = Storage(path)
    with sqlite3.connect(path) as conn:
        for column in ("price_limit", "expires_at_block", "on_expiry", "waiting_for_price"):
            conn.execute(f"ALTER TABLE jobs DROP COLUMN {column}")
        conn.execute(
            "INSERT INTO jobs (id, type, action, netuids_json, network, status, amount_tao, total_slices, "
            "interval_blocks, max_slippage_pct, created_at) VALUES ('J-1','TWAP','Stake','[1]','testnet','running',10,2,1,0.5,'2026-12-25')"
        )
    old = Storage(path).get_job("J-1")
    assert (old.priceLimit, old.expiresAtBlock, old.onExpiry, old.waitingForPrice) == (None, None, "stop", False)
    new.append_slice("J-1", JobSlice(slice=1, block=1, amountTao=5, fillPrice=0.02, slippagePct=0.5))
    assert len(new.get_job("J-1").log) == 1
