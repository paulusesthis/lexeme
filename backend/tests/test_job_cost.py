"""The cost a job reports is for the whole order, not for its average slice."""

import asyncio

import pytest

from taoroute.amm import quote_trade, walk_pool
from taoroute.models import Job, JobSlice, SubnetPool, TwapRequest

run = asyncio.run


def job(fills, action="Stake", type="TWAP", amount=10.0):
    log = [JobSlice(slice=i + 1, block=i, amountTao=amount, fillPrice=p, slippagePct=s) for i, (p, s) in enumerate(fills)]
    return Job(
        id="x", type=type, action=action, netuids=[2], network="testnet", status="completed", amountTao=50,
        totalSlices=5, intervalBlocks=1, maxSlippagePct=0.5, createdAt="2026-12-27", log=log,
    )


@pytest.mark.parametrize("action,direction", [("Stake", "stake"), ("Unstake", "unstake"), ("Stop loss (TWAP)", "unstake")])
def test_the_total_is_what_the_quote_promised(action, direction):
    """A tester staked 50 TAO in 5 slices. The router said -2.08% and the finished job said -0.41%."""
    pool = SubnetPool(netuid=2, name="", alphaPrice=0.001972, liquidityTao=2430, change24h=0, netApy=10)
    fills = walk_pool(pool.alphaPrice, pool.liquidityTao, [10.0] * 5, direction)
    done = job(fills, action)
    assert max(s for _, s in fills) < 0.42
    if direction == "stake":
        assert done.costPct == pytest.approx(quote_trade(pool, 50).costPct, abs=0.01) and done.costPct > 2
    else:
        assert 1.5 < done.costPct < 2.1


def test_other_trades_can_make_it_better():
    assert job([(0.0020, 0.4), (0.0015, 0.4)]).costPct < 0


def test_one_slice_costs_its_slippage_and_the_fee():
    assert job([(0.002, 0.4)]).costPct == pytest.approx(0.45, abs=0.001)


def test_no_total_without_one_starting_price():
    assert job([]).costPct is None
    assert job([(0.002, 0.4)], "Rebalance", "Rebalance").costPct is None
    assert job([(0.002, 0.0)], "Change validator", "Validator").costPct is None


def test_a_real_job_reports_it(engine, chain, storage):
    made = run(engine.submit_twap(TwapRequest(netuid=1, amountTao=10, slices=3, intervalBlocks=10, dryRun=False)))
    for chain.block in (1000, 1010, 1020):
        run(engine._tick_jobs())
    done = storage.get_job(made.id)
    assert done.status == "completed" and done.costPct > max(s.slippagePct for s in done.log)
    assert done.model_dump()["costPct"] == done.costPct
