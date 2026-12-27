from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field, computed_field

from .config import DEFAULT_EXPIRE_BLOCKS, MAX_EXPIRE_BLOCKS, TAO_SUPPLY, NetworkId

WatcherKind = Literal["limit-stake", "take-profit", "stop-loss"]
WatcherStatus = Literal["watching", "paused", "triggered"]
ExecutionMode = Literal["twap", "instant"]
JobType = Literal["TWAP", "Limit", "Rebalance", "Validator"]
JobStatus = Literal["running", "paused", "completed", "dry-run", "aborted", "expired"]
OnExpiry = Literal["stop", "send"]
TradeDirection = Literal["stake", "unstake"]


class SubnetPool(BaseModel):
    netuid: int
    name: str = ""  # Set on-chain by the subnet's owner. Many have none.
    stakingOpen: bool = True  # False until the subnet is opened for staking. Listed, never traded.
    logoUrl: str = ""  # Likewise. Checked to be a public https address, but not that it works.
    alphaPrice: float
    # None means "not known", never zero.
    change24h: Optional[float] = None
    liquidityTao: float
    alphaReserve: float = 0.0
    rawApy: Optional[float] = None
    netApy: Optional[float] = None
    emissionPct: float = 0.0
    source: Literal["live", "fallback"] = "live"


class Validator(BaseModel):
    """Someone to stake with on one subnet, and what they have been paying stakers."""

    hotkey: str
    name: str = ""  # Set on-chain by its owner and not verified by anyone, so always show the hotkey too.
    netApy: Optional[float] = None  # After their take, over the last `apyDays`
    apyDays: int = 0  # Days of history behind netApy, at most 7. Zero means only the latest payout.
    daysPaid: Optional[int] = None  # On how many of those days stakers earned something
    paying: bool = True  # Whether they paid stakers at the latest payout. Only these can be staked with.
    takePct: float
    stakedAlpha: float
    sharePct: float  # Of the stake held by all of this subnet's validators
    recommended: bool = False


class StakeHolding(BaseModel):
    """What this wallet has staked with one validator on one subnet."""

    netuid: int
    hotkey: str
    name: str = ""  # As on Validator. Also empty if they are not paying stakers.
    amountTao: float
    alpha: float
    netApy: Optional[float] = None
    paying: bool = False  # Whether they paid stakers in the latest epoch


class ValidatorChangeRequest(BaseModel):
    """Move stake to another validator on the same subnet. Nothing is sold, so there is no slippage or swap fee."""

    network: NetworkId = "testnet"
    netuid: int
    toHotkey: Optional[str] = None  # The recommended validator if empty
    fromHotkey: Optional[str] = None  # Only needed when the stake is with several
    dryRun: bool = True


class LocalWalletInfo(BaseModel):
    name: str
    address: str
    fullAddress: str
    path: str


class WalletState(BaseModel):
    mode: Literal["sandbox", "local"] = "sandbox"
    walletName: str = "sandbox"
    address: str
    fullAddress: str
    freeTao: float
    stakedTao: float
    custody: str = "Non-Custodial"
    stakedByNetuid: dict[int, float] = Field(default_factory=dict)
    walletReady: bool = False
    keyStatus: Literal["none", "plaintext", "locked", "unlocked"] = "none"
    # False when the chain could not be read, so balances may be missing or old.
    balancesLive: bool = True
    # Stake on root or on subnets Lexeme does not list. Shown, never traded.
    otherStakedTao: float = 0.0
    network: NetworkId = "testnet"
    availableLocalWallets: list[LocalWalletInfo] = Field(default_factory=list)


class WalletSelectRequest(BaseModel):
    mode: Literal["sandbox", "local"]
    walletName: Optional[str] = None


class WalletUnlockRequest(BaseModel):
    walletName: str
    passphrase: str


class NetworkStatus(BaseModel):
    network: NetworkId
    endpoint: str
    connected: bool
    currentBlock: int
    sdkAvailable: bool
    mode: Literal["Dry-Run", "Live"]


class TradeQuote(BaseModel):
    netuid: int
    amountTao: float
    liquidityTao: float
    alphaPrice: float
    slices: int
    sliceTao: float
    # The whole order, slippage and swap fee together, if nobody else trades while it runs
    costPct: float
    costTao: float
    # Slippage of the largest slice on its own
    slicePct: float
    roundTripCostPct: float
    effectiveNetApy: Optional[float] = None
    breakEvenDays: Optional[float] = None


class TwapRequest(BaseModel):
    network: NetworkId = "testnet"
    direction: TradeDirection = "stake"
    netuid: int
    amountTao: float = Field(..., gt=0, le=TAO_SUPPLY)
    maxSlippagePct: float = Field(0.5, gt=0, le=20)
    slices: Optional[int] = Field(None, ge=1, le=200)
    intervalBlocks: int = Field(10, ge=1, le=500)
    autoPause: bool = True
    dryRun: bool = True
    hotkeySs58: Optional[str] = None  # The validator to stake with. Lexeme picks one if this is empty.
    # Send a slice only while the pool price stays within this many percent of where it started
    priceLimitPct: Optional[float] = Field(None, gt=0, le=50)
    # With a price limit, how long to keep trying, and whether to then stop or send the rest at any price
    expireBlocks: int = Field(DEFAULT_EXPIRE_BLOCKS, ge=1, le=MAX_EXPIRE_BLOCKS)
    onExpiry: OnExpiry = "stop"


class WatcherCreate(BaseModel):
    network: NetworkId = "testnet"
    kind: WatcherKind
    netuid: int
    targetPrice: float = Field(..., gt=0)
    amountTao: float = Field(..., gt=0, le=TAO_SUPPLY)
    maxSlippagePct: float = Field(0.5, gt=0, le=20)
    executionMode: ExecutionMode = "twap"
    dryRun: bool = True
    hotkeySs58: Optional[str] = None  # As on TwapRequest


class Watcher(BaseModel):
    id: str  # Internal and unique across wallets. Show label instead.
    number: int = 0  # Set when saved
    network: NetworkId = "testnet"
    kind: WatcherKind
    netuid: int
    targetPrice: float
    amountTao: float
    maxSlippagePct: float
    executionMode: ExecutionMode = "twap"
    status: WatcherStatus = "watching"
    dryRun: bool = True
    createdAt: str
    hotkeySs58: Optional[str] = None

    @computed_field
    @property
    def label(self) -> str:
        """What people see, counted per wallet: W-001, W-002, ..."""
        return f"W-{self.number:03d}"


class TargetWeight(BaseModel):
    netuid: int
    pct: float = Field(..., ge=0, le=100)


class RebalanceLeg(BaseModel):
    fromNetuid: int
    toNetuid: int
    amountTao: float
    slices: int
    estCostPct: float


class RebalancePlanRequest(BaseModel):
    network: NetworkId = "testnet"
    targets: list[TargetWeight]
    maxSlippagePct: float = Field(0.5, gt=0, le=20)
    intervalBlocks: int = Field(25, ge=1, le=500)


class RebalancePlan(BaseModel):
    totalStakedTao: float
    totalMoveTao: float
    totalSlices: int
    estCostTao: float
    legs: list[RebalanceLeg]


class RebalanceExecuteRequest(RebalancePlanRequest):
    dryRun: bool = True


class JobSlice(BaseModel):
    slice: int
    block: int
    amountTao: float
    fillPrice: float
    slippagePct: float
    hash: Optional[str] = None
    fromNetuid: Optional[int] = None
    toNetuid: Optional[int] = None


class Job(BaseModel):
    id: str  # Internal and unique across wallets. Show label instead.
    number: int = 0  # Set when saved
    walletKey: str = Field("", exclude=True)
    # The slice being sent right now. Still set after a restart if Lexeme stopped mid-send.
    inFlight: int = Field(0, exclude=True)
    type: JobType
    action: str
    netuids: list[int]
    network: NetworkId
    status: JobStatus
    amountTao: float
    totalSlices: int
    intervalBlocks: int
    maxSlippagePct: float
    autoPause: bool = True
    dryRun: bool = True
    pauseReason: Optional[str] = None
    createdAt: str
    # Who the stake goes to. Empty on an unstake, and on a rebalance, which can involve several.
    validatorHotkey: str = ""
    validatorName: str = ""
    # The pool price no slice may push past. The other three only mean something with it.
    priceLimit: Optional[float] = None
    expiresAtBlock: Optional[int] = None
    onExpiry: OnExpiry = "stop"
    waitingForPrice: bool = False
    log: list[JobSlice] = Field(default_factory=list)

    @computed_field
    @property
    def label(self) -> str:
        """What people see, counted per wallet: J-001, J-002, ..."""
        return f"J-{self.number:03d}"


class PoolStats(BaseModel):
    totalStakedTao: float
    activeJobs: int
    activeSubnets: int
    currentBlock: int
    network: NetworkId
    connected: bool
