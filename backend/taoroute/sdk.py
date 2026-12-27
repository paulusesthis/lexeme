from __future__ import annotations

import asyncio
import weakref
from typing import Optional

from .config import BLOCK_SECONDS, NetworkId
from .engine import ExecutionEngine
from .models import (
    Job,
    OnExpiry,
    RebalanceExecuteRequest,
    RebalancePlan,
    RebalancePlanRequest,
    StakeHolding,
    SubnetPool,
    TargetWeight,
    TradeDirection,
    TradeQuote,
    TwapRequest,
    Validator,
    ValidatorChangeRequest,
    Watcher,
    WatcherCreate,
    WatcherKind,
)
from .storage import Storage
from .subtensor_client import SubtensorClient


def _close_loop(loop: asyncio.AbstractEventLoop) -> None:
    """End the open chain connections first, or Python prints "Task was destroyed" when a script finishes."""
    tasks = asyncio.all_tasks(loop)
    for task in tasks:
        task.cancel()
    if tasks:
        loop.run_until_complete(asyncio.gather(*tasks, return_exceptions=True))
    loop.close()


class Router:
    """
    High-level Python SDK for Lexeme.

    Example:
        from taoroute import Router

        router = Router(network="finney", dry_run=True)
        job = router.twap(netuid=1, amount=50, max_slippage=0.5)
    """

    def __init__(
        self,
        wallet: Optional[str] = None,
        network: NetworkId = "testnet",
        dry_run: bool = True,
    ) -> None:
        self.wallet = wallet
        self.network: NetworkId = network
        self.dry_run = dry_run
        self.storage = Storage()
        self.client = SubtensorClient(storage=self.storage)
        if wallet:
            if wallet.lower() == "sandbox":
                self.client.select_wallet("sandbox")
            else:
                self.client.select_wallet("local", wallet)
        self.engine = ExecutionEngine(self.client, self.storage)
        # One loop for the Router's lifetime: the client's sockets and locks belong to the loop that made them.
        self._loop = asyncio.new_event_loop()
        weakref.finalize(self, _close_loop, self._loop)

    def _run(self, coro):
        return self._loop.run_until_complete(coro)

    def pools(self) -> list[SubnetPool]:
        async def load() -> list[SubnetPool]:
            await self.client.refresh_market_stats(self.network)
            return await self.client.get_pools(self.network)

        return self._run(load())

    def validators(self, netuid: int) -> list[Validator]:
        """Validators paying stakers on a subnet. The first is the one Lexeme recommends."""
        return self._run(self.client.get_validators(self.network, netuid))

    def holdings(self, netuid: int) -> list[StakeHolding]:
        """Who your stake on a subnet is with, largest first."""
        return self._run(self.client.get_holdings(self.network, netuid))

    def change_validator(
        self, netuid: int, to: Optional[str] = None, origin: Optional[str] = None, dry_run: Optional[bool] = None
    ) -> Job:
        """
        Move your stake on a subnet to another validator without unstaking it. `to` is a hotkey, or the
        recommended validator if left out. `origin` is only needed when the stake is with several.
        """
        req = ValidatorChangeRequest(
            network=self.network,
            netuid=netuid,
            toHotkey=to,
            fromHotkey=origin,
            dryRun=self.dry_run if dry_run is None else dry_run,
        )
        return self._run(self.engine.submit_validator_change(req))

    def quote(self, netuid: int, amount: float, max_slippage: float = 0.5, slices: Optional[int] = None) -> TradeQuote:
        return self._run(self.engine.get_quote(self.network, netuid, amount, max_slippage, slices))

    def twap(
        self,
        netuid: int,
        amount: float,
        direction: TradeDirection = "stake",
        max_slippage: float = 0.5,
        slices: Optional[int] = None,
        interval_blocks: int = 10,
        auto_pause: bool = True,
        dry_run: Optional[bool] = None,
        validator: Optional[str] = None,
        price_limit: Optional[float] = None,
        expire_hours: float = 24.0,
        on_expiry: OnExpiry = "stop",
    ) -> Job:
        """
        `validator` is a hotkey from validators(). Without one, stake goes to the recommended validator.
        `price_limit` holds back any slice that would push the price more than that percent from where it
        started. After `expire_hours` the rest is dropped, or sent anyway with on_expiry="send".
        """
        req = TwapRequest(
            network=self.network,
            direction=direction,
            netuid=netuid,
            amountTao=amount,
            maxSlippagePct=max_slippage,
            slices=slices,
            intervalBlocks=interval_blocks,
            autoPause=auto_pause,
            hotkeySs58=validator,
            priceLimitPct=price_limit,
            expireBlocks=max(1, round(expire_hours * 3600 / BLOCK_SECONDS)),
            onExpiry=on_expiry,
            dryRun=self.dry_run if dry_run is None else dry_run,
        )
        return self._run(self.engine.submit_twap(req))

    def limit(
        self,
        netuid: int,
        kind: WatcherKind,
        target_price: float,
        amount: float,
        max_slippage: float = 0.5,
        dry_run: Optional[bool] = None,
    ) -> Watcher:
        req = WatcherCreate(
            network=self.network,
            kind=kind,
            netuid=netuid,
            targetPrice=target_price,
            amountTao=amount,
            maxSlippagePct=max_slippage,
            dryRun=self.dry_run if dry_run is None else dry_run,
        )
        return self._run(self.engine.create_watcher(req))

    def plan_rebalance(self, targets: dict[int, float], max_slippage: float = 0.5) -> RebalancePlan:
        req = RebalancePlanRequest(
            network=self.network,
            targets=[TargetWeight(netuid=k, pct=v) for k, v in targets.items()],
            maxSlippagePct=max_slippage,
        )
        return self._run(self.engine.build_rebalance_plan(req))

    def rebalance(
        self,
        targets: dict[int, float],
        max_slippage: float = 0.5,
        interval_blocks: int = 25,
        dry_run: Optional[bool] = None,
    ) -> Job:
        req = RebalanceExecuteRequest(
            network=self.network,
            targets=[TargetWeight(netuid=k, pct=v) for k, v in targets.items()],
            maxSlippagePct=max_slippage,
            intervalBlocks=interval_blocks,
            dryRun=self.dry_run if dry_run is None else dry_run,
        )
        return self._run(self.engine.submit_rebalance(req))
