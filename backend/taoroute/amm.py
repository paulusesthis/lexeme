from __future__ import annotations

import math
from typing import Optional

from .config import CARRY_FACTOR, MIN_TWAP_SLICES
from .models import RebalanceLeg, RebalancePlan, SubnetPool, TargetWeight, TradeQuote


def price_impact_pct(liquidity_tao: float, amount_tao: float) -> float:
    """Exact constant-product (x * y = k) price impact in percent."""
    if amount_tao <= 0 or liquidity_tao <= 0:
        return 0.0
    return (amount_tao / (liquidity_tao + amount_tao)) * 100.0


def stake_limit_price(spot: float, max_slippage_pct: float) -> float:
    """
    Highest pool price a stake may end on. The chain limits the *final* price, which moves
    about twice as far as the average fill, so the cap is squared to bound the average.
    """
    return spot / (1.0 - max_slippage_pct / 100.0) ** 2


def unstake_limit_price(spot: float, max_slippage_pct: float) -> float:
    """Lowest pool price an unstake may end on. See stake_limit_price."""
    return spot * (1.0 - max_slippage_pct / 100.0) ** 2


def move_limit_price(from_spot: float, to_spot: float, max_slippage_pct: float) -> float:
    """
    Lowest acceptable origin/destination rate. Here the chain limits the *average* rate,
    and a move crosses two pools, so the cap applies once to each.
    """
    return (from_spot / to_spot) * (1.0 - max_slippage_pct / 100.0) ** 2


def quote_trade(
    pool: SubnetPool,
    amount_tao: float,
    max_slippage_pct: float = 0.5,
    slices: Optional[int] = None,
) -> TradeQuote:
    """Compare instant market swap vs. slippage-capped TWAP and compute Net APY / break-even."""
    amount = max(0.0, float(amount_tao))
    liq = max(1e-6, float(pool.liquidityTao))

    cap = max(0.01, float(max_slippage_pct)) / 100.0 / (1.0 + CARRY_FACTOR)
    cap = min(cap, 0.95)
    largest_slice = (liq * cap) / (1.0 - cap)

    if slices is not None:
        count = max(1, int(slices))
    elif amount <= 0:
        count = MIN_TWAP_SLICES
    else:
        count = max(MIN_TWAP_SLICES, math.ceil(amount / max(largest_slice, 1e-6)))

    slice_tao = amount / count if count > 0 else 0.0
    instant_pct = price_impact_pct(liq, amount)
    carry = 1.0 + CARRY_FACTOR if count > 1 else 1.0
    twap_pct = min(instant_pct, price_impact_pct(liq, slice_tao) * carry)
    saved_pct = max(0.0, instant_pct - twap_pct)
    saved_tao = (amount * saved_pct) / 100.0

    # Round-trip (entry + exit) slippage cost against annual net APY
    round_trip_pct = twap_pct * 2.0
    effective_net_apy = None if pool.netApy is None else round(max(0.0, pool.netApy - round_trip_pct), 2)
    break_even_days = round(round_trip_pct / (pool.netApy / 365.0), 1) if pool.netApy else None

    return TradeQuote(
        netuid=pool.netuid,
        amountTao=round(amount, 4),
        liquidityTao=round(liq, 2),
        alphaPrice=pool.alphaPrice,
        slices=count,
        sliceTao=round(slice_tao, 4),
        instantPct=round(instant_pct, 3),
        twapPct=round(twap_pct, 3),
        savedPct=round(saved_pct, 3),
        savedTao=round(saved_tao, 4),
        roundTripSlippagePct=round(round_trip_pct, 3),
        effectiveNetApy=effective_net_apy,
        breakEvenDays=break_even_days,
    )


def plan_rebalance(
    staked_by_netuid: dict[int, float],
    targets: list[TargetWeight],
    pools_by_netuid: dict[int, SubnetPool],
    max_slippage_pct: float = 0.5,
) -> RebalancePlan:
    """Compute minimal low-slippage move legs to bring current stakes to target percentages."""
    total_staked = sum(max(0.0, v) for v in staked_by_netuid.values())
    if total_staked <= 0 or not targets:
        return RebalancePlan(
            totalStakedTao=0.0,
            totalMoveTao=0.0,
            totalSlices=0,
            estSlippageCostTao=0.0,
            legs=[],
        )

    total_pct = sum(t.pct for t in targets)
    if total_pct <= 0:
        return RebalancePlan(
            totalStakedTao=round(total_staked, 4),
            totalMoveTao=0.0,
            totalSlices=0,
            estSlippageCostTao=0.0,
            legs=[],
        )

    target_map = {t.netuid: (t.pct / total_pct) * total_staked for t in targets}
    all_netuids = sorted(set(staked_by_netuid.keys()) | set(target_map.keys()))

    overweight: list[list[float | int]] = []
    underweight: list[list[float | int]] = []

    for nid in all_netuids:
        current = staked_by_netuid.get(nid, 0.0)
        desired = target_map.get(nid, 0.0)
        delta = current - desired
        if delta > 0.05:
            overweight.append([nid, delta])
        elif delta < -0.05:
            underweight.append([nid, -delta])

    legs: list[RebalanceLeg] = []
    i = 0
    j = 0
    while i < len(overweight) and j < len(underweight):
        from_nid = int(overweight[i][0])
        to_nid = int(underweight[j][0])
        avail = float(overweight[i][1])
        need = float(underweight[j][1])
        move = min(avail, need)

        from_pool = pools_by_netuid.get(from_nid)
        to_pool = pools_by_netuid.get(to_nid)
        bottleneck_liq = min(
            from_pool.liquidityTao if from_pool else 1000.0,
            to_pool.liquidityTao if to_pool else 1000.0,
        )
        dummy_pool = to_pool or SubnetPool(
            netuid=to_nid,
            name=f"SN{to_nid}",
            alphaPrice=0.02,
            liquidityTao=bottleneck_liq,
        )
        # Estimate combined leg slippage conservatively
        q = quote_trade(
            dummy_pool.model_copy(update={"liquidityTao": bottleneck_liq}),
            move,
            max_slippage_pct=max_slippage_pct,
        )
        leg_slices = q.slices
        est_slip = round(price_impact_pct(bottleneck_liq, move / leg_slices) * 1.4, 3)

        legs.append(
            RebalanceLeg(
                fromNetuid=from_nid,
                toNetuid=to_nid,
                amountTao=round(move, 4),
                slices=leg_slices,
                estSlippagePct=est_slip,
            )
        )

        overweight[i][1] = avail - move
        underweight[j][1] = need - move
        if float(overweight[i][1]) <= 0.05:
            i += 1
        if float(underweight[j][1]) <= 0.05:
            j += 1

    total_move = round(sum(leg.amountTao for leg in legs), 4)
    total_slices = sum(leg.slices for leg in legs)
    est_cost = round(sum(leg.amountTao * (leg.estSlippagePct / 100.0) for leg in legs), 4)

    return RebalancePlan(
        totalStakedTao=round(total_staked, 4),
        totalMoveTao=total_move,
        totalSlices=total_slices,
        estSlippageCostTao=est_cost,
        legs=legs,
    )
