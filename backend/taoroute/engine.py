from __future__ import annotations

import asyncio
import logging
from typing import Optional

from .amm import plan_rebalance, price_impact_pct, quote_trade
from .config import NetworkId, mainnet_enabled, public_demo
from .errors import ChainUnavailable, InvalidOrder, LexemeError, MainnetLocked, SlippageExceeded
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
from .subtensor_client import MAINNET_LOCKED_MESSAGE, SubtensorClient

log = logging.getLogger("lexeme")

SLICE_QUOTE_MAX_AGE = 3.0
MAX_SLIPPAGE_ATTEMPTS = 3
SLIPPAGE_RETRY_BLOCKS = 5


def require_live_allowed(network: NetworkId) -> None:
    if network == "finney" and not mainnet_enabled():
        raise MainnetLocked(MAINNET_LOCKED_MESSAGE)


def require_pool(pools: dict[int, SubnetPool], netuid: int) -> SubnetPool:
    pool = pools.get(netuid)
    if pool is None:
        raise InvalidOrder(f"SN{netuid} has no live pool on this network.")
    return pool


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
        self._retries: dict[str, tuple[int, int]] = {}  # job id -> (attempts, retry at block)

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
            await self._tick_all()
            await asyncio.sleep(3.0)

    async def _tick_all(self) -> None:
        # The hosted demo runs every visitor's sandbox; locally only the selected wallet trades.
        owners = self.storage.active_wallet_keys() if public_demo() else ["sandbox"]
        for owner in owners:
            with self.client.acting_for(owner):
                for tick in (self._tick_jobs, self._tick_watchers):
                    try:
                        await tick()
                    except ChainUnavailable as exc:
                        log.warning("Holding all orders: %s", exc)
                    except Exception:
                        log.exception("Unexpected error in the execution loop")

    async def _tick_jobs(self) -> None:
        wallet_key = self.client.wallet_key
        for job in self.storage.list_jobs(status="running", wallet_key=wallet_key):
            if self.client.wallet_key != wallet_key:
                return  # The wallet was switched mid-loop; these jobs are not the new wallet's.
            if len(job.log) >= job.totalSlices:
                self.storage.update_job_status(job.id, "completed")
                continue
            try:
                await self._run_next_slice(job)
            except ChainUnavailable as exc:
                # Not the job's fault: leave it running and try again next tick.
                log.warning("Holding %s: %s", job.id, exc)
            except Exception as exc:
                if not isinstance(exc, LexemeError):
                    log.exception("Slice failed on %s", job.id)
                self._pause(job, f"Paused on slice {len(job.log) + 1}: {exc}")

    def _pause(self, job: Job, reason: str) -> None:
        self._retries.pop(job.id, None)
        current = self.storage.get_job(job.id)
        if current and current.status == "running":
            self.storage.update_job_status(job.id, "paused", pause_reason=reason)

    async def _run_next_slice(self, job: Job) -> None:
        if not job.dryRun:
            require_live_allowed(job.network)
        block = await self.client.get_live_block(job.network)
        if job.log and block < job.log[-1].block + job.intervalBlocks:
            return
        attempts, retry_at = self._retries.get(job.id, (0, 0))
        if block < retry_at:
            return

        number = len(job.log) + 1
        schedule = (self.storage.get_job_plan_meta(job.id) or {}).get("slices", [])
        if number <= len(schedule):
            spec = schedule[number - 1]
            netuid = int(spec["netuid"])
            from_nid, to_nid = spec.get("fromNetuid"), spec.get("toNetuid")
            amount = float(spec["amountTao"])
            direction = str(spec.get("direction", "stake"))
        else:
            netuid = job.netuids[0]
            from_nid = to_nid = None
            amount = round(job.amountTao / max(1, job.totalSlices), 4)
            direction = "unstake" if "unstake" in job.action.lower() else "stake"

        pools = await self.client.get_live_pools(job.network, max_age=SLICE_QUOTE_MAX_AGE)
        pool = require_pool(pools, netuid)
        source = require_pool(pools, int(from_nid)) if from_nid is not None else pool

        # A move trades against both pools, so the shallower one decides.
        est_slippage = round(price_impact_pct(min(pool.liquidityTao, source.liquidityTao), amount), 3)
        if job.autoPause and est_slippage > job.maxSlippagePct:
            self._pause(
                job,
                f"Auto-paused: slice {number} quoted at -{est_slippage:.2f}%, "
                f"exceeding your -{job.maxSlippagePct:.2f}% slippage cap.",
            )
            return

        # With auto-pause off the user accepted the quoted impact, so the on-chain limit
        # only guards against the price moving further than that.
        limit_pct = job.maxSlippagePct if job.autoPause else min(95.0, est_slippage + job.maxSlippagePct)
        try:
            tx_hash, filled_block = await self.client.execute_stake_slice(
                network=job.network,
                direction=direction,
                netuid=netuid,
                amount_tao=amount,
                max_slippage_pct=limit_pct,
                dry_run=job.dryRun,
                alpha_price=source.alphaPrice,
                from_netuid=from_nid,
                to_netuid=to_nid,
                to_alpha_price=pool.alphaPrice,
            )
        except SlippageExceeded:
            if attempts + 1 >= MAX_SLIPPAGE_ATTEMPTS:
                raise
            # Rejected on-chain, so nothing was traded. Give the pool time to settle.
            self._retries[job.id] = (attempts + 1, block + SLIPPAGE_RETRY_BLOCKS)
            return

        self._retries.pop(job.id, None)
        self.storage.append_slice(
            job.id,
            JobSlice(
                slice=number,
                block=filled_block,
                amountTao=round(amount, 4),
                fillPrice=round(pool.alphaPrice * (1.0 + est_slippage / 100.0), 6),
                slippagePct=est_slippage,
                hash=tx_hash,
                fromNetuid=from_nid,
                toNetuid=to_nid,
            ),
        )
        current = self.storage.get_job(job.id)
        # An abort or pause that arrived while the slice was in flight must stand.
        if number >= job.totalSlices and current and current.status == "running":
            self.storage.update_job_status(job.id, "dry-run" if job.dryRun else "completed")

    async def _tick_watchers(self) -> None:
        watchers = [
            w for w in self.storage.list_watchers(wallet_key=self.client.wallet_key) if w.status == "watching"
        ]
        if not watchers:
            return
        pools_cache: dict[NetworkId, dict[int, SubnetPool]] = {}
        unavailable: set[NetworkId] = set()
        for w in watchers:
            if w.network in unavailable:
                continue
            if w.network not in pools_cache:
                try:
                    pools_cache[w.network] = await self.client.get_live_pools(w.network)
                except ChainUnavailable as exc:
                    log.warning("Not checking %s watchers: %s", w.network, exc)
                    unavailable.add(w.network)
                    continue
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
                try:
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
                except ChainUnavailable:
                    self.storage.update_watcher_status(w.id, "watching")  # Try again next tick.
                except Exception:
                    log.exception("Watcher %s triggered but its order was refused", w.id)
                    self.storage.update_watcher_status(w.id, "paused")

    # ---------- High-Level Operations ----------

    async def get_quote(
        self,
        network: NetworkId,
        netuid: int,
        amount_tao: float,
        max_slippage_pct: float = 0.5,
        slices: Optional[int] = None,
    ) -> TradeQuote:
        pool = require_pool(await self.client.get_live_pools(network), netuid)
        return quote_trade(pool, amount_tao, max_slippage_pct=max_slippage_pct, slices=slices)

    async def submit_twap(
        self,
        req: TwapRequest,
        job_type: str = "TWAP",
        action_label: Optional[str] = None,
    ) -> Job:
        if not req.dryRun:
            require_live_allowed(req.network)
        quote = await self.get_quote(
            req.network,
            req.netuid,
            req.amountTao,
            max_slippage_pct=req.maxSlippagePct,
            slices=req.slices,
        )
        block = await self.client.get_live_block(req.network)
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
        pool_map = await self.client.get_live_pools(req.network)
        for target in req.targets:
            require_pool(pool_map, target.netuid)
        wallet = await self.client.get_wallet(req.network)
        if not wallet.balancesLive:
            raise ChainUnavailable("Your staked positions could not be read, so a rebalance cannot be planned.")
        return plan_rebalance(
            staked_by_netuid=wallet.stakedByNetuid,
            targets=req.targets,
            pools_by_netuid=pool_map,
            max_slippage_pct=req.maxSlippagePct,
        )

    async def submit_rebalance(self, req: RebalanceExecuteRequest) -> Job:
        if not req.dryRun:
            require_live_allowed(req.network)
        plan = await self.build_rebalance_plan(req)
        pool_map = await self.client.get_live_pools(req.network)
        block = await self.client.get_live_block(req.network)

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
                p, source = pool_map[spec["toNetuid"]], pool_map[spec["fromNetuid"]]
                price = p.alphaPrice
                slip = round(price_impact_pct(min(p.liquidityTao, source.liquidityTao), spec["amountTao"]), 3)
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
        if not req.dryRun:
            require_live_allowed(req.network)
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
