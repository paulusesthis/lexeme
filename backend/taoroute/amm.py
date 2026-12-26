from __future__ import annotations

import math
from typing import Optional

from .config import MIN_TWAP_SLICES, SLICE_MARGIN
from .models import RebalanceLeg, RebalancePlan, SubnetPool, TargetWeight, TradeQuote


def price_impact_pct(liquidity_tao: float, amount_tao: float) -> float:
    """Exact constant-product (x * y = k) price impact in percent."""
    if amount_tao <= 0 or liquidity_tao <= 0:
        return 0.0
    return (amount_tao / (liquidity_tao + amount_tao)) * 100.0


def slippage_tao(liquidity_tao: float, amount_tao: float) -> float:
    """TAO an order loses to slippage in one pool."""
    return amount_tao * price_impact_pct(liquidity_tao, amount_tao) / 100.0


def walk_pool(price: float, liquidity_tao: float, amounts_tao: list[float], direction: str) -> list[tuple[float, float]]:
    """
    (fill price, slippage percent) of each slice when nobody else trades in between.
    Every slice starts at the price the one before it left behind.
    """
    fills = []
    liquidity_tao = max(1e-6, liquidity_tao)
    traded = 0.0
    for amount in amounts_tao:
        slip = price_impact_pct(liquidity_tao + traded, amount)
        moved = (1.0 + traded / liquidity_tao) ** 2
        if direction == "unstake":
            fills.append((price / moved * (1.0 - slip / 100.0), slip))
        else:
            fills.append((price * moved / (1.0 - slip / 100.0), slip))
        traded += amount
    return fills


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
    """
    What an order costs and how many slices keep each one under the cap.

    The cost is for the whole order and assumes nobody else trades while it runs. Slicing does not
    lower it: on mainnet most pool prices stay where a trade leaves them.
    """
    amount = max(0.0, float(amount_tao))
    liq = max(1e-6, float(pool.liquidityTao))

    cap = max(0.01, float(max_slippage_pct)) / 100.0 / (1.0 + SLICE_MARGIN)
    cap = min(cap, 0.95)
    largest_slice = (liq * cap) / (1.0 - cap)

    if slices is not None:
        count = max(1, int(slices))
    elif amount <= 0:
        count = MIN_TWAP_SLICES
    else:
        count = max(MIN_TWAP_SLICES, math.ceil(amount / max(largest_slice, 1e-6)))

    slice_tao = amount / count if count > 0 else 0.0
    cost_pct = price_impact_pct(liq, amount)

    # Round-trip (entry + exit) slippage cost against annual net APY
    round_trip_pct = cost_pct * 2.0
    effective_net_apy = None if pool.netApy is None else round(max(0.0, pool.netApy - round_trip_pct), 2)
    break_even_days = round(round_trip_pct / (pool.netApy / 365.0), 1) if pool.netApy else None

    return TradeQuote(
        netuid=pool.netuid,
        amountTao=round(amount, 4),
        liquidityTao=round(liq, 2),
        alphaPrice=pool.alphaPrice,
        slices=count,
        sliceTao=round(slice_tao, 4),
        costPct=round(cost_pct, 3),
        costTao=round(slippage_tao(liq, amount), 4),
        slicePct=round(price_impact_pct(liq, slice_tao), 3),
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
    """Compute the fewest moves that bring current stakes to target percentages, and what they cost."""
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
    traded: dict[int, float] = {}  # TAO already moved through each pool, which later legs pay for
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
            alphaPrice=0.02,
            liquidityTao=bottleneck_liq,
        )
        q = quote_trade(
            dummy_pool.model_copy(update={"liquidityTao": bottleneck_liq}),
            move,
            max_slippage_pct=max_slippage_pct,
        )
        leg_slices = q.slices
        lost_tao = 0.0
        for nid, pool in ((from_nid, from_pool), (to_nid, to_pool)):
            liq = pool.liquidityTao if pool else 1000.0
            before = traded.get(nid, 0.0)
            lost_tao += slippage_tao(liq, before + move) - slippage_tao(liq, before)
            traded[nid] = before + move
        est_slip = round(lost_tao / move * 100.0, 3)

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
