import asyncio

import pytest

from taoroute.amm import plan_rebalance, price_impact_pct, quote_trade, walk_pool
from taoroute.config import SWAP_FEE
from taoroute.errors import LexemeError, SlippageExceeded
from taoroute.models import SubnetPool, TargetWeight
from taoroute.subtensor_client import (
    RAO, StakePosition, build_stake_call, chain_error, decode_stake_info, pick_unstake_position,
    submission_error,
)

A, B = "0x" + "aa" * 32, "0x" + "bb" * 32


def compact(n):
    if n < 1 << 6:
        return bytes([n << 2])
    if n < 1 << 14:
        return ((n << 2) | 1).to_bytes(2, "little")
    if n < 1 << 30:
        return ((n << 2) | 2).to_bytes(4, "little")
    size = max(4, (n.bit_length() + 7) // 8)
    return bytes([((size - 4) << 2) | 3]) + n.to_bytes(size, "little")


def call(direction="stake", amount=10.0, cap=0.5, positions=(), from_netuid=None, to_netuid=None):
    return build_stake_call(
        direction=direction, netuid=1, amount_tao=amount, max_slippage_pct=cap, alpha_price=0.02,
        positions=list(positions), from_netuid=from_netuid, to_netuid=to_netuid, to_alpha_price=0.05,
        resolve_hotkey=lambda _n: B,
    )


def test_stake_info_round_trip():
    raw = compact(3)
    for netuid, stake in ((0, 5), (100, 20_000), (64, 987_654_321_012)):
        raw += b"\xaa" * 32 + b"\xcc" * 32 + compact(netuid) + compact(stake) + compact(0) * 4 + b"\x01"
    assert decode_stake_info("0x" + raw.hex()) == [
        StakePosition(A, 0, 5), StakePosition(A, 100, 20_000), StakePosition(A, 64, 987_654_321_012)
    ]
    with pytest.raises(ValueError):
        decode_stake_info("0x" + (raw + b"\x00").hex())


def test_unstake_uses_the_validator_that_holds_the_stake():
    held = [StakePosition(A, 1, 1000), StakePosition(B, 1, 500), StakePosition(B, 2, 9999)]
    assert pick_unstake_position(held, 1, 400) == (B, 400)
    assert pick_unstake_position(held, 1, 800) == (A, 800)
    assert pick_unstake_position(held, 1, 1015) == (A, 1000)
    with pytest.raises(LexemeError):
        pick_unstake_position(held, 1, 1200)
    with pytest.raises(LexemeError):
        pick_unstake_position(held, 7, 1)


@pytest.mark.parametrize("cap", [0.1, 0.5, 5.0])
def test_limits_allow_a_full_slice_but_nothing_past_the_cap(cap):
    """Replays the chain's own limit checks on a constant-product pool."""
    tao, alpha = 1000.0, 50_000.0  # price 0.02
    at_cap = tao * (cap / 100) / (1 - cap / 100)
    for size, fits in ((at_cap * 0.999, True), (at_cap * 1.001, False)):
        _, p = call(amount=size, cap=cap)
        assert ((tao + size) ** 2 / (tao * alpha) <= p["limit_price"] / RAO) is fits
        held = [StakePosition(A, 1, 10**15)]
        name, p = call("unstake", size, cap, held)
        sold = p["amount_unstaked"] / RAO
        assert name == "remove_stake_limit"
        assert (tao * alpha / (alpha + sold) ** 2 >= p["limit_price"] / RAO) is fits
        # Move into an equally deep pool priced at 0.05: the chain checks the average rate.
        name, p = call("move", size, cap, held, 1, 64)
        x, alpha_2 = p["alpha_amount"] / RAO, tao / 0.05
        received = alpha_2 * tao * x / (tao * alpha + 2 * tao * x)
        assert name == "move_stake_limit"
        if fits:
            assert received / x >= p["limit_price"] / RAO
    quote = quote_trade(SubnetPool(netuid=1, name="x", alphaPrice=0.02, liquidityTao=tao), 200, cap)
    assert quote.sliceTao <= at_cap and price_impact_pct(tao, quote.sliceTao) <= cap


def test_every_call_is_limited_and_all_or_nothing():
    held = [StakePosition(A, 1, 10**15)]
    for name, params in (call(), call("unstake", positions=held), call("move", positions=held, from_netuid=1, to_netuid=64)):
        assert name.endswith("_limit") and params["limit_price"] > 0 and params["allow_partial"] is False


def test_only_slippage_errors_are_retryable():
    assert isinstance(chain_error({"name": "SlippageTooHigh"}), SlippageExceeded)
    assert not isinstance(chain_error({"name": "AmountTooLow"}), SlippageExceeded)


def test_unknown_yield_and_change_are_blank_not_invented(chain):
    pool = asyncio.run(chain.get_pools("testnet"))[0]
    assert pool.source == "live" and (pool.rawApy, pool.netApy, pool.change24h) == (None, None, None)
    assert quote_trade(pool, 10).breakEvenDays is None
    chain._cache_stats["testnet"] = (0.0, {1: {"rawApy": 50.0, "netApy": 40.0, "price24hAgo": 0.016}})
    pool = asyncio.run(chain.get_pools("testnet"))[0]
    assert (pool.netApy, pool.change24h) == (40.0, 25.0)
    chain.online = False
    pool = asyncio.run(chain.get_pools("testnet"))[0]
    assert pool.source == "fallback" and (pool.netApy, pool.change24h) == (None, None)


def test_uncertain_submissions_warn_about_trading_twice():
    refused = submission_error(Exception({"code": 1010, "message": "Invalid Transaction", "data": "balance too low"}))
    assert str(refused) == "The network refused this transaction: balance too low"
    assert "traded twice" in str(submission_error(Exception("socket closed")))
    assert "traded twice" in str(submission_error(Exception({"code": -32000, "message": "timeout"})))


@pytest.mark.parametrize("direction", ["stake", "unstake"])
def test_slicing_never_claims_to_make_an_order_cheaper(direction):
    """Slices that follow each other through one pool add up to exactly the cost quoted for the whole order."""
    pool = SubnetPool(netuid=1, name="x", alphaPrice=0.02, liquidityTao=1146)
    once, sliced = quote_trade(pool, 50, slices=1), quote_trade(pool, 50)
    assert sliced.slices == 9 and sliced.slicePct < 0.5
    assert (sliced.costPct, sliced.costTao) == (once.costPct, once.costTao) == (4.227, 2.1134)

    fee = 50 * SWAP_FEE  # Taken before the swap
    amounts = [(50 - fee) / 9] * 9
    fills = walk_pool(0.02, 1146, amounts, direction)
    if direction == "stake":
        kept = sum(tao / price for tao, (price, _) in zip(amounts, fills)) * 0.02  # Alpha bought, at the price before the order
    else:
        kept = sum(tao / 0.02 * price for tao, (price, _) in zip(amounts, fills))  # TAO received for Alpha that was worth 50
    assert 50 - kept == pytest.approx(once.costTao, abs=1e-4)


@pytest.mark.parametrize(
    "liquidity, amount, expected_pct",
    [(1000.0, 500.0, 33.3557), (1000.0, 1.0, 0.1502)],
)
def test_cost_counts_the_fee_before_the_swap(liquidity, amount, expected_pct):
    """Worked out by hand from x * y = k, with the fee taken off the TAO first."""
    into_pool = amount * (1 - SWAP_FEE)
    alpha_out = liquidity * into_pool / (liquidity + into_pool)  # One Alpha is worth one TAO here
    pool = SubnetPool(netuid=1, name="x", alphaPrice=1.0, liquidityTao=liquidity)
    quote = quote_trade(pool, amount)
    assert quote.costTao == pytest.approx(amount - alpha_out, abs=1e-4)
    assert quote.costPct == pytest.approx(expected_pct, abs=1e-3)


def test_rebalance_cost_covers_both_pools_and_every_leg():
    pools = {n: SubnetPool(netuid=n, name="x", alphaPrice=0.02, liquidityTao=1000) for n in (1, 2, 3)}
    plan = plan_rebalance({1: 100.0}, [TargetWeight(netuid=2, pct=50), TargetWeight(netuid=3, pct=50)], pools)
    # 100 leaves one pool, and 50 enters each of the other two.
    # The swap fee is paid once per move, not once per pool.
    expected = 100 * 100 / 1100 + 2 * 50 * 50 / 1050 + 100 * SWAP_FEE
    assert plan.totalMoveTao == 100 and plan.estCostTao == pytest.approx(expected, abs=0.01)
