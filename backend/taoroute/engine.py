from __future__ import annotations

import asyncio
import logging
import math
from typing import Optional

from .amm import plan_rebalance, price_impact_pct, quote_trade
from .config import DEMO_KEPT_JOBS, DEMO_MAX_ACTIVE, MAX_SLICES, NetworkId, mainnet_enabled, public_demo
from .errors import (
    ChainUnavailable,
    InvalidOrder,
    LexemeError,
    MainnetLocked,
    SlippageExceeded,
    WalletSwitched,
)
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
    Validator,
    Watcher,
    WatcherCreate,
)
from .storage import Storage, utc_now
from .subtensor_client import (
    MAINNET_LOCKED_MESSAGE,
    RAO,
    StakePosition,
    SubtensorClient,
    sale_size,
    split_sale,
)

log = logging.getLogger("lexeme")

SLICE_QUOTE_MAX_AGE = 3.0
MAX_SLIPPAGE_ATTEMPTS = 3
SLIPPAGE_RETRY_BLOCKS = 5
STOP_TIMEOUT = 60.0
# Stake worth less than this is too small for the chain to accept on its own.
DUST_TAO = 0.002


def require_live_allowed(network: NetworkId) -> None:
    if network == "finney" and not mainnet_enabled():
        raise MainnetLocked(MAINNET_LOCKED_MESSAGE)


def require_slices(count: int) -> None:
    if count > MAX_SLICES:
        raise InvalidOrder(
            f"This order needs {count:,} slices, and the limit is {MAX_SLICES:,}. Lower the amount or raise the slippage cap."
        )


def is_local(wallet_key: str) -> bool:
    return wallet_key.startswith("local:")


def require_pool(pools: dict[int, SubnetPool], netuid: int) -> SubnetPool:
    pool = pools.get(netuid)
    if pool is None:
        raise InvalidOrder(f"SN{netuid} is not open for trading on this network.")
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
        self._stopping = False
        self._wake: Optional[asyncio.Event] = None
        self._retries: dict[str, tuple[int, int]] = {}  # job id -> (attempts, retry at block)

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._running = True
            self._stopping = False
            self._wake = asyncio.Event()
            self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        """Let a slice that is already being sent finish, so its result is recorded, then stop."""
        self._running = False
        self._stopping = True
        if self._wake:
            self._wake.set()
        if self._task:
            try:
                await asyncio.wait_for(self._task, STOP_TIMEOUT)
            except (asyncio.CancelledError, asyncio.TimeoutError):
                pass

    async def _loop(self) -> None:
        while self._running:
            await self._tick_all()
            if self._wake:
                try:
                    await asyncio.wait_for(self._wake.wait(), 3.0)
                except asyncio.TimeoutError:
                    pass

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
            if self._stopping or self.client.wallet_key != wallet_key:
                return  # If the wallet was switched, these jobs are not the new wallet's.
            if len(job.log) >= job.totalSlices:
                self.storage.update_job_status(job.id, "completed")
                continue
            try:
                await self._run_next_slice(job, wallet_key)
            except WalletSwitched:
                return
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

    async def _run_next_slice(self, job: Job, wallet_key: str) -> None:
        if job.inFlight:
            self._pause(
                job,
                f"Lexeme stopped while slice {job.inFlight} was being sent, so it may have gone through. "
                "Check your stake before resuming, or it could be traded twice.",
            )
            self.storage.set_in_flight(job.id, 0)  # Only once the job is safely paused
            return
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
            sale = (str(spec["hotkey"]), int(spec["alphaRao"])) if spec.get("hotkey") else None
            validator = spec.get("validator")
        else:
            netuid = job.netuids[0]
            from_nid = to_nid = None
            amount = round(job.amountTao / max(1, job.totalSlices), 4)
            direction = "unstake" if "unstake" in job.action.lower() else "stake"
            sale = validator = None

        pools = await self.client.get_live_pools(
            job.network, max_age=SLICE_QUOTE_MAX_AGE, only={netuid} | ({int(from_nid)} if from_nid is not None else set())
        )
        pool = require_pool(pools, netuid)
        source = require_pool(pools, int(from_nid)) if from_nid is not None else pool

        if sale:
            amount = sale[1] / RAO * source.alphaPrice  # What this much Alpha is worth now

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
        # The sandbox settles instantly, so only a real transaction can be left half-sent.
        if is_local(wallet_key) and not job.dryRun:
            self.storage.set_in_flight(job.id, number)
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
                sale=sale,
                wallet_key=wallet_key,
                validator=validator,
            )
        except Exception as exc:
            # We know how this ended, unlike a crash, so the slice is no longer in flight.
            self.storage.set_in_flight(job.id, 0)
            if not isinstance(exc, SlippageExceeded):
                raise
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
        wallet_key = self.client.wallet_key
        watchers = [w for w in self.storage.list_watchers(wallet_key=wallet_key) if w.status == "watching"]
        if not watchers:
            return
        pools_cache: dict[NetworkId, dict[int, SubnetPool]] = {}
        unavailable: set[NetworkId] = set()
        for w in watchers:
            if self._stopping or self.client.wallet_key != wallet_key:
                return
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

            if triggered and self.client.wallet_key == wallet_key:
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
                            hotkeySs58=await self._still_available(w),
                        ),
                        job_type="Limit",
                        action_label=f"{w.kind.replace('-', ' ').capitalize()} ({'Instant' if is_instant else 'TWAP'})",
                    )
                except (ChainUnavailable, WalletSwitched):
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
        # Taken before any waiting, so the job belongs to the wallet that placed it.
        wallet_key = self.client.wallet_key
        if not req.dryRun:
            require_live_allowed(req.network)
        self._limit_demo(wallet_key)
        quote = await self.get_quote(
            req.network,
            req.netuid,
            req.amountTao,
            max_slippage_pct=req.maxSlippagePct,
            slices=req.slices,
        )
        require_slices(quote.slices)
        validator = None
        if req.direction == "stake":
            validator = await self._choose_validator(req.network, req.netuid, req.hotkeySs58, live=self._is_real(req.dryRun, wallet_key))
        block = await self.client.get_live_block(req.network)
        slice_tao = req.amountTao / quote.slices  # The quote's own figure is rounded for display
        specs: list[dict] = [
            {"netuid": req.netuid, "amountTao": slice_tao, "direction": req.direction} for _ in range(quote.slices)
        ]
        if validator:
            for spec in specs:
                spec["validator"] = validator.hotkey
        if req.direction == "unstake" and is_local(wallet_key) and not req.dryRun:
            held = await self._sellable(req.network, wallet_key)
            specs = self._plan_sale(held, req.netuid, req.amountTao, quote.slices, quote.alphaPrice, {"direction": "unstake"})
            require_slices(len(specs))
        self._require_wallet(wallet_key)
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
            totalSlices=len(specs),
            intervalBlocks=req.intervalBlocks,
            maxSlippagePct=req.maxSlippagePct,
            autoPause=req.autoPause,
            dryRun=req.dryRun,
            createdAt=utc_now(),
            validatorHotkey=validator.hotkey if validator else "",
            validatorName=validator.name if validator else "",
            log=log,
        )
        return self.storage.create_job(job, plan_meta={"slices": specs}, wallet_key=wallet_key)

    @staticmethod
    def _is_real(dry_run: bool, wallet_key: str) -> bool:
        return is_local(wallet_key) and not dry_run

    async def _choose_validator(
        self, network: NetworkId, netuid: int, hotkey: Optional[str], live: bool
    ) -> Optional[Validator]:
        """
        The validator asked for, or else the recommended one. None if nobody on the subnet is paying stakers.
        Settled once per order, so all of it ends up in one place.
        """
        try:
            validators = await self.client.get_validators(network, netuid)
        except ChainUnavailable:
            if live or hotkey:
                raise  # Never send real stake somewhere we have not checked.
            return None
        if hotkey:
            chosen = next((v for v in validators if v.hotkey == hotkey), None)
            if chosen is None:
                raise InvalidOrder(f"That validator is not paying stakers on SN{netuid} right now. Choose another.")
            return chosen
        return next((v for v in validators if v.recommended), None)

    async def _still_available(self, watcher: Watcher) -> Optional[str]:
        """The validator picked when the watcher was made, unless it has since stopped paying. Then Lexeme picks."""
        if not watcher.hotkeySs58:
            return None
        validators = await self.client.get_validators(watcher.network, watcher.netuid)
        return watcher.hotkeySs58 if any(v.hotkey == watcher.hotkeySs58 for v in validators) else None

    def _require_wallet(self, wallet_key: str) -> None:
        if self.client.wallet_key != wallet_key:
            raise WalletSwitched("The selected wallet changed, so the order was not placed. Try again.")

    def _limit_demo(self, wallet_key: str) -> None:
        """The hosted demo is open to anyone, so keep each visitor's share of it bounded."""
        if not public_demo():
            return
        self.storage.prune_finished_jobs(wallet_key, DEMO_KEPT_JOBS)
        active = sum(j.status in ("running", "paused") for j in self.storage.list_jobs(wallet_key=wallet_key))
        watching = sum(w.status != "triggered" for w in self.storage.list_watchers(wallet_key=wallet_key))
        if max(active, watching) >= DEMO_MAX_ACTIVE:
            raise InvalidOrder("This demo sandbox is full. Abort a job or cancel a watcher first.")

    async def _sellable(self, network: NetworkId, wallet_key: str) -> dict[int, list[StakePosition]]:
        """The wallet's stake by subnet, without crumbs too small to sell. Updated in place as sales are planned."""
        address = self.client.address_of(wallet_key.removeprefix("local:"))
        pools = await self.client.get_live_pools(network)
        held: dict[int, list[StakePosition]] = {}
        for p in await self.client.get_stake_positions(network, address, max_age=0.0):
            if p.netuid in pools and p.alpha_rao / RAO * pools[p.netuid].alphaPrice >= DUST_TAO:
                held.setdefault(p.netuid, []).append(p)
        return held

    @staticmethod
    def _plan_sale(
        held: dict[int, list[StakePosition]], netuid: int, amount_tao: float, slices: int, price: float, extra: dict
    ) -> list[dict]:
        """
        Fix each slice's validator and Alpha amount now. A TAO amount would need ever more Alpha
        as the order pushes the price down, and run out before the last slice.
        """
        positions = held.get(netuid, [])
        total = sum(p.alpha_rao for p in positions)
        if total <= 0:
            raise InvalidOrder(f"This wallet has no stake on SN{netuid}.")
        alpha = sale_size(total, int(amount_tao / price * RAO), netuid)
        sales = split_sale(positions, alpha, math.ceil(alpha / max(1, slices)))
        for hotkey, sold in sales:
            i = next(i for i, p in enumerate(positions) if p.hotkey == hotkey)
            positions[i] = positions[i]._replace(alpha_rao=positions[i].alpha_rao - sold)
        held[netuid] = [p for p in positions if p.alpha_rao > 0]
        return [
            {"netuid": netuid, "amountTao": sold / RAO * price, "hotkey": hotkey, "alphaRao": sold, **extra}
            for hotkey, sold in sales
        ]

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
        wallet_key = self.client.wallet_key
        if not req.dryRun:
            require_live_allowed(req.network)
        self._limit_demo(wallet_key)
        plan = await self.build_rebalance_plan(req)
        if plan.totalStakedTao <= 0:
            raise InvalidOrder("You have nothing staked on this network yet, so there is nothing to rebalance. Stake into a subnet first.")
        if not plan.legs:
            raise InvalidOrder("Your stake already matches these targets, so there is nothing to move.")
        require_slices(plan.totalSlices)
        pool_map = await self.client.get_live_pools(req.network)
        block = await self.client.get_live_block(req.network)

        held = await self._sellable(req.network, wallet_key) if is_local(wallet_key) and not req.dryRun else None
        self._require_wallet(wallet_key)

        real = self._is_real(req.dryRun, wallet_key)
        destinations = {
            netuid: await self._choose_validator(req.network, netuid, None, live=real)
            for netuid in {leg.toNetuid for leg in plan.legs}
        }
        self._require_wallet(wallet_key)

        slice_specs: list[dict] = []
        netuids: list[int] = []
        for leg in plan.legs:
            for n in (leg.fromNetuid, leg.toNetuid):
                if n not in netuids:
                    netuids.append(n)
            into = destinations.get(leg.toNetuid)
            route = {
                **({"validator": into.hotkey} if into else {}),
                "netuid": leg.toNetuid, "fromNetuid": leg.fromNetuid, "toNetuid": leg.toNetuid, "direction": "move",
            }
            if held is not None:
                price = pool_map[leg.fromNetuid].alphaPrice
                slice_specs += self._plan_sale(held, leg.fromNetuid, leg.amountTao, leg.slices, price, route)
                continue
            per_slice = leg.amountTao / max(1, leg.slices)
            for _ in range(leg.slices):
                slice_specs.append({**route, "amountTao": per_slice})

        require_slices(len(slice_specs))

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
                        amountTao=round(spec["amountTao"], 4),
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
            status=status,  # type: ignore[arg-type]
            amountTao=plan.totalMoveTao,
            totalSlices=len(slice_specs),
            intervalBlocks=req.intervalBlocks,
            maxSlippagePct=req.maxSlippagePct,
            autoPause=True,
            dryRun=req.dryRun,
            createdAt=utc_now(),
            log=log,
        )
        return self.storage.create_job(job, plan_meta={"slices": slice_specs}, wallet_key=wallet_key)

    async def create_watcher(self, req: WatcherCreate) -> Watcher:
        wallet_key = self.client.wallet_key
        if not req.dryRun:
            require_live_allowed(req.network)
        self._limit_demo(wallet_key)
        # Better to refuse now than when the price finally gets there.
        quote = await self.get_quote(req.network, req.netuid, req.amountTao, req.maxSlippagePct)
        if req.executionMode == "twap":
            require_slices(quote.slices)
        # Only a validator the user picked is kept. Otherwise the best one is chosen when the price is reached.
        chosen = None
        if req.hotkeySs58 and req.kind == "limit-stake":
            chosen = await self._choose_validator(req.network, req.netuid, req.hotkeySs58, live=True)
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
            hotkeySs58=chosen.hotkey if chosen else None,
        )
        return self.storage.create_watcher(watcher, wallet_key=wallet_key)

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
            activeSubnets=sum(p.stakingOpen for p in pools),
            currentBlock=status.currentBlock,
            network=network,
            connected=status.connected,
        )
