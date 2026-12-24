from __future__ import annotations

import asyncio
from typing import Optional

from .amm import plan_rebalance, price_impact_pct, quote_trade
from .config import NetworkId
from .models import (
    Job,
    JobSlice,
    PoolStats,
    RebalanceExecuteRequest,
    RebalancePlan,
    RebalancePlanRequest,
    SubnetPool,
    TradeQuote,
    TwapRequest,
    Watcher,
    WatcherCreate,
)
from .storage import Storage, utc_now
from .subtensor_client import SubtensorClient


class ExecutionEngine:
    """
    Async background execution daemon for Lexeme:
    - Schedules and executes TWAP & Rebalance slices with real-time slippage guardrails
    - Evaluates Limit / Take-Profit / Stop-Loss watchers against live Alpha prices
    """

    def __init__(self, client: SubtensorClient, storage: Storage) -> None:
        self.client = client
        self.storage = storage
        self._task: Optional[asyncio.Task[None]] = None
        self._running = False

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._running = True
            self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    async def _loop(self) -> None:
        while self._running:
            try:
                await self._tick_jobs()
                await self._tick_watchers()
            except Exception:
                pass
            await asyncio.sleep(3.0)

    async def _tick_jobs(self) -> None:
        running_jobs = self.storage.list_jobs(status="running", wallet_key=self.client.wallet_key)
        for job in running_jobs:
            filled = len(job.log)
            if filled >= job.totalSlices:
                self.storage.update_job_status(job.id, "completed")
                continue

            pools = await self.client.get_pools(job.network)
            pool_map = {p.netuid: p for p in pools}
            next_slice_num = filled + 1

            meta = self.storage.get_job_plan_meta(job.id) or {}
            slice_schedule = meta.get("slices", [])

            if slice_schedule and next_slice_num <= len(slice_schedule):
                spec = slice_schedule[next_slice_num - 1]
                target_nid = int(spec["netuid"])
                from_nid = spec.get("fromNetuid")
                to_nid = spec.get("toNetuid")
                slice_amount = float(spec["amountTao"])
                direction = str(spec.get("direction", "stake"))
            else:
                target_nid = job.netuids[0]
                from_nid = None
                to_nid = None
                slice_amount = round(job.amountTao / max(1, job.totalSlices), 4)
                direction = "unstake" if "unstake" in job.action.lower() else "stake"

            pool = pool_map.get(target_nid) or (pools[0] if pools else None)
            if not pool:
                continue

            est_slippage = round(price_impact_pct(pool.liquidityTao, slice_amount), 3)
            if job.autoPause and est_slippage > job.maxSlippagePct:
                self.storage.update_job_status(
                    job.id,
                    "paused",
                    pause_reason=(
                        f"Auto-paused: slice {next_slice_num} quoted at -{est_slippage:.2f}%, "
                        f"exceeding your -{job.maxSlippagePct:.2f}% slippage cap."
                    ),
                )
                continue

            try:
                source_pool = pool_map.get(from_nid) if from_nid is not None else pool
                effective_alpha_price = source_pool.alphaPrice if source_pool else pool.alphaPrice
                tx_hash, block = await self.client.execute_stake_slice(
                    network=job.network,
                    direction=direction,
                    netuid=target_nid,
                    amount_tao=slice_amount,
                    max_slippage_pct=job.maxSlippagePct,
                    dry_run=job.dryRun,
                    alpha_price=effective_alpha_price,
                    from_netuid=from_nid,
                    to_netuid=to_nid,
                )
            except Exception as exc:
                self.storage.update_job_status(
                    job.id,
                    "paused",
                    pause_reason=f"Paused on slice {next_slice_num}: {exc}",
                )
                continue

            fill_price = round(pool.alphaPrice * (1.0 + est_slippage / 100.0), 6)
            new_slice = JobSlice(
                slice=next_slice_num,
                block=block,
                amountTao=round(slice_amount, 4),
                fillPrice=fill_price,
                slippagePct=est_slippage,
                hash=tx_hash,
                fromNetuid=from_nid,
                toNetuid=to_nid,
            )
            self.storage.append_slice(job.id, new_slice)

            if next_slice_num >= job.totalSlices:
                final_status = "dry-run" if job.dryRun else "completed"
                self.storage.update_job_status(job.id, final_status)

    async def _tick_watchers(self) -> None:
        watchers = [
            w for w in self.storage.list_watchers(wallet_key=self.client.wallet_key) if w.status == "watching"
        ]
        if not watchers:
            return
        pools_cache: dict[NetworkId, dict[int, SubnetPool]] = {}
        for w in watchers:
            if w.network not in pools_cache:
                pools = await self.client.get_pools(w.network)
                pools_cache[w.network] = {p.netuid: p for p in pools}
            pool = pools_cache[w.network].get(w.netuid)
            if not pool:
                continue

            triggered = False
            if w.kind in ("limit-stake", "stop-loss") and pool.alphaPrice <= w.targetPrice:
                triggered = True
            elif w.kind == "take-profit" and pool.alphaPrice >= w.targetPrice:
                triggered = True

            if triggered:
                self.storage.update_watcher_status(w.id, "triggered")
                direction = "stake" if w.kind == "limit-stake" else "unstake"
                is_instant = w.executionMode == "instant"
                await self.submit_twap(
                    TwapRequest(
                        network=w.network,
                        direction=direction,
                        netuid=w.netuid,
                        amountTao=w.amountTao,
                        maxSlippagePct=w.maxSlippagePct,
                        slices=1 if is_instant else None,
                        intervalBlocks=1 if is_instant else 10,
                        autoPause=not is_instant,
                        dryRun=w.dryRun,
                    ),
                    job_type="Limit",
                    action_label=f"{w.kind.replace('-', ' ').capitalize()} ({'Instant' if is_instant else 'TWAP'})",
                )

    # ---------- High-Level Operations ----------

    async def get_quote(
        self,
        network: NetworkId,
        netuid: int,
        amount_tao: float,
        max_slippage_pct: float = 0.5,
        slices: Optional[int] = None,
    ) -> TradeQuote:
        pools = await self.client.get_pools(network)
        pool = next((p for p in pools if p.netuid == netuid), pools[0])
        return quote_trade(pool, amount_tao, max_slippage_pct=max_slippage_pct, slices=slices)

    async def submit_twap(
        self,
        req: TwapRequest,
        job_type: str = "TWAP",
        action_label: Optional[str] = None,
    ) -> Job:
        quote = await self.get_quote(
            req.network,
            req.netuid,
            req.amountTao,
            max_slippage_pct=req.maxSlippagePct,
            slices=req.slices,
        )
        block = await self.client.get_current_block(req.network)
        job_id = self.storage.next_job_id()
        action = action_label or ("Stake" if req.direction == "stake" else "Unstake")

        # If dry-run, immediately simulate all slices so the user gets an instant complete preview
        log: list[JobSlice] = []
        status = "running"
        if req.dryRun:
            status = "dry-run"
            for i in range(1, quote.slices + 1):
                fill_price = round(quote.alphaPrice * (1.0 + quote.twapPct / 100.0), 6)
                log.append(
                    JobSlice(
                        slice=i,
                        block=block + (i - 1) * req.intervalBlocks,
                        amountTao=round(quote.sliceTao, 4),
                        fillPrice=fill_price,
                        slippagePct=round(quote.twapPct, 3),
                        hash=None,
                    )
                )

        job = Job(
            id=job_id,
            type=job_type,  # type: ignore[arg-type]
            action=action,
            netuids=[req.netuid],
            network=req.network,
            status=status,  # type: ignore[arg-type]
            amountTao=round(req.amountTao, 4),
            totalSlices=quote.slices,
            intervalBlocks=req.intervalBlocks,
            maxSlippagePct=req.maxSlippagePct,
            autoPause=req.autoPause,
            dryRun=req.dryRun,
            createdAt=utc_now(),
            log=log,
        )
        plan_meta = {
            "slices": [
                {"netuid": req.netuid, "amountTao": quote.sliceTao, "direction": req.direction}
                for _ in range(quote.slices)
            ]
        }
        return self.storage.create_job(job, plan_meta=plan_meta, wallet_key=self.client.wallet_key)

    async def build_rebalance_plan(self, req: RebalancePlanRequest) -> RebalancePlan:
        wallet = await self.client.get_wallet(req.network)
        pools = await self.client.get_pools(req.network)
        pool_map = {p.netuid: p for p in pools}
        return plan_rebalance(
            staked_by_netuid=wallet.stakedByNetuid,
            targets=req.targets,
            pools_by_netuid=pool_map,
            max_slippage_pct=req.maxSlippagePct,
        )

    async def submit_rebalance(self, req: RebalanceExecuteRequest) -> Job:
        plan = await self.build_rebalance_plan(req)
        pools = await self.client.get_pools(req.network)
        pool_map = {p.netuid: p for p in pools}
        block = await self.client.get_current_block(req.network)

        slice_specs: list[dict] = []
        netuids: list[int] = []
        for leg in plan.legs:
            for n in (leg.fromNetuid, leg.toNetuid):
                if n not in netuids:
                    netuids.append(n)
            per_slice = leg.amountTao / max(1, leg.slices)
            for _ in range(leg.slices):
                slice_specs.append(
                    {
                        "netuid": leg.toNetuid,
                        "fromNetuid": leg.fromNetuid,
                        "toNetuid": leg.toNetuid,
                        "amountTao": round(per_slice, 4),
                        "direction": "move",
                    }
                )

        if not slice_specs:
            netuids = [t.netuid for t in req.targets] or [1]

        log: list[JobSlice] = []
        status = "dry-run" if req.dryRun else "running"
        if req.dryRun:
            for idx, spec in enumerate(slice_specs, start=1):
                p = pool_map.get(spec["toNetuid"])
                price = p.alphaPrice if p else 0.02
                slip = round(price_impact_pct(p.liquidityTao if p else 1000.0, spec["amountTao"]), 3)
                log.append(
                    JobSlice(
                        slice=idx,
                        block=block + (idx - 1) * req.intervalBlocks,
                        amountTao=spec["amountTao"],
                        fillPrice=round(price * (1.0 + slip / 100.0), 6),
                        slippagePct=slip,
                        hash=None,
                        fromNetuid=spec["fromNetuid"],
                        toNetuid=spec["toNetuid"],
                    )
                )

        job = Job(
            id=self.storage.next_job_id(),
            type="Rebalance",
            action="Rebalance",
            netuids=netuids,
            network=req.network,
            status=status if slice_specs else "completed",  # type: ignore[arg-type]
            amountTao=plan.totalMoveTao,
            totalSlices=max(1, len(slice_specs)),
            intervalBlocks=req.intervalBlocks,
            maxSlippagePct=req.maxSlippagePct,
            autoPause=True,
            dryRun=req.dryRun,
            createdAt=utc_now(),
            log=log,
        )
        return self.storage.create_job(job, plan_meta={"slices": slice_specs}, wallet_key=self.client.wallet_key)

    async def create_watcher(self, req: WatcherCreate) -> Watcher:
        watcher = Watcher(
            id=self.storage.next_watcher_id(),
            network=req.network,
            kind=req.kind,
            netuid=req.netuid,
            targetPrice=req.targetPrice,
            amountTao=req.amountTao,
            maxSlippagePct=req.maxSlippagePct,
            executionMode=req.executionMode,
            status="watching",
            dryRun=req.dryRun,
            createdAt=utc_now(),
        )
        return self.storage.create_watcher(watcher, wallet_key=self.client.wallet_key)

    async def get_pool_stats(self, network: NetworkId) -> PoolStats:
        wallet = await self.client.get_wallet(network)
        pools = await self.client.get_pools(network)
        status = await self.client.get_status(network)
        jobs = self.storage.list_jobs(network=network, wallet_key=self.client.wallet_key)
        active_jobs = sum(1 for j in jobs if j.status in ("running", "paused"))

        # Compute real cumulative slippage saved ONLY from live (non-dry-run) filled slices
        saved_tao = 0.0
        pool_map = {p.netuid: p for p in pools}
        for j in jobs:
            if j.dryRun or not j.log:
                continue
            filled_tao = sum(s.amountTao for s in j.log)
            if filled_tao <= 0 or not j.netuids:
                continue
            pool = pool_map.get(j.netuids[0])
            if not pool:
                continue
            instant_pct = price_impact_pct(pool.liquidityTao, filled_tao)
            avg_actual_pct = sum(s.slippagePct * s.amountTao for s in j.log) / filled_tao
            saved_pct = max(0.0, instant_pct - avg_actual_pct)
            saved_tao += (filled_tao * saved_pct) / 100.0

        return PoolStats(
            totalStakedTao=wallet.stakedTao,
            activeJobs=active_jobs,
            slippageSaved30dTao=round(saved_tao, 2),
            activeSubnets=len(pools),
            currentBlock=status.currentBlock,
            network=network,
            connected=status.connected,
        )
