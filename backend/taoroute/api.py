from __future__ import annotations

import asyncio
import re
import secrets
from contextlib import asynccontextmanager
from typing import Optional
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from .config import TAO_SUPPLY, NetworkId, allowed_hosts, allowed_origins, api_token, public_demo
from .engine import PAUSED_BY_USER, ExecutionEngine
from .errors import LexemeError
from .models import (
    Job,
    NetworkStatus,
    PoolStats,
    RebalanceExecuteRequest,
    RebalancePlan,
    RebalancePlanRequest,
    StakeHolding,
    SubnetPool,
    TradeQuote,
    TwapRequest,
    Validator,
    ValidatorChangeRequest,
    WalletSelectRequest,
    WalletState,
    WalletUnlockRequest,
    Watcher,
    WatcherCreate,
)
from .storage import Storage
from .subtensor_client import SubtensorClient

storage = Storage()
client = SubtensorClient(storage=storage)
engine = ExecutionEngine(client, storage)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    engine.start()
    warming = asyncio.create_task(client.warm_up())
    try:
        yield
    finally:
        warming.cancel()
        await engine.stop()


app = FastAPI(
    title="Lexeme API",
    version="0.1.0",
    description="Non-custodial Bittensor dTAO execution router, slippage-capped TWAP, limit watcher, and basket rebalancer.",
    lifespan=lifespan,
)

DEMO = public_demo()
TOKEN = "" if DEMO else api_token()
ALLOWED_ORIGINS = allowed_origins()
ALLOWED_HOSTS = allowed_hosts()
VISITOR_ID = re.compile(r"[A-Za-z0-9-]{16,64}")


def _sandbox_owner(request: Request) -> str:
    """On the hosted demo each browser sends its own random ID and gets its own sandbox."""
    visitor = request.headers.get("x-lexeme-visitor", "")
    return f"sandbox:{visitor}" if DEMO and VISITOR_ID.fullmatch(visitor) else "sandbox"


def _refusal(request: Request) -> Optional[tuple[int, str]]:
    """
    This API can sign trades, so being on localhost is not enough: any web page can send
    requests there. Host stops DNS rebinding, Origin stops other sites, and the token
    stops anything that cannot read this user's files.
    """
    host = urlsplit(f"//{request.headers.get('host', '')}").hostname
    if host not in ALLOWED_HOSTS:
        return 403, "Host not allowed. Add it to LEXEME_ALLOWED_HOSTS."
    origin = request.headers.get("origin")
    if origin is not None and origin not in ALLOWED_ORIGINS:
        return 403, "Origin not allowed. Add it to LEXEME_ALLOWED_ORIGINS."
    if request.url.path == "/api/health":
        return None
    sent = request.headers.get("authorization", "")
    if not secrets.compare_digest(sent.encode(), f"Bearer {TOKEN}".encode()):
        return 401, "Missing or invalid API token."
    return None


@app.middleware("http")
async def guard(request: Request, call_next):
    refusal = None if DEMO else _refusal(request)
    if refusal:
        return JSONResponse({"detail": refusal[1]}, status_code=refusal[0])
    with client.acting_for(_sandbox_owner(request)):
        return await call_next(request)


@app.exception_handler(LexemeError)
async def lexeme_error(_request: Request, exc: LexemeError):
    return JSONResponse({"detail": str(exc)}, status_code=exc.status_code)


# With every subnet listed, the pool list is large but compresses well.
app.add_middleware(GZipMiddleware, minimum_size=1000)

# Added last so it wraps the guard and answers preflight requests itself.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if DEMO else sorted(ALLOWED_ORIGINS),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=NetworkStatus)
async def health(network: NetworkId = Query("testnet")):
    return await client.get_status(network)


@app.get("/api/stats", response_model=PoolStats)
async def stats(network: NetworkId = Query("testnet")):
    return await engine.get_pool_stats(network)


@app.get("/api/subnets", response_model=list[SubnetPool])
async def subnets(network: NetworkId = Query("finney")):
    client.refresh_market_stats_soon(network)
    return await client.get_pools(network)


@app.get("/api/validators", response_model=list[Validator])
async def validators(netuid: int = Query(..., ge=1, le=65535), network: NetworkId = Query("testnet")):
    # Only for subnets that take stake, so this cannot be used to make the server read arbitrary ones.
    if netuid not in await client.get_live_pools(network):
        return []
    return await client.get_validators(network, netuid)


@app.get("/api/holdings", response_model=list[StakeHolding])
async def holdings(netuid: int = Query(..., ge=1, le=65535), network: NetworkId = Query("testnet")):
    """Who this wallet's stake on a subnet is with."""
    return await client.get_holdings(network, netuid)


@app.get("/api/holdings/apy", response_model=dict[int, Optional[float]])
async def held_yields(network: NetworkId = Query("testnet")):
    """Net APY this wallet earns on each subnet it holds, by netuid."""
    return await client.get_held_yields(network)


@app.post("/api/validators/change", response_model=Job)
async def change_validator(req: ValidatorChangeRequest):
    return await engine.submit_validator_change(req)


@app.get("/api/wallet", response_model=WalletState)
async def wallet(network: NetworkId = Query("testnet")):
    return await client.get_wallet(network)


@app.post("/api/wallet/select", response_model=WalletState)
async def select_wallet(req: WalletSelectRequest, network: NetworkId = Query("testnet")):
    client.select_wallet(req.mode, req.walletName)
    return await client.get_wallet(network)


@app.post("/api/wallet/unlock", response_model=WalletState)
async def unlock_wallet(req: WalletUnlockRequest, network: NetworkId = Query("testnet")):
    # Key derivation is deliberately slow, so keep it off the event loop.
    await run_in_threadpool(client.unlock_wallet, req.walletName, req.passphrase)
    return await client.get_wallet(network)


@app.post("/api/wallet/sandbox/reset", response_model=WalletState)
async def reset_sandbox(
    seedPortfolio: bool = Query(False),
    network: NetworkId = Query("testnet"),
):
    client.reset_sandbox(seed_portfolio=seedPortfolio)
    return await client.get_wallet(network)


@app.post("/api/wallet/sandbox/topup", response_model=WalletState)
async def topup_sandbox(
    amount: float = Query(100.0, gt=0, le=10000),
    network: NetworkId = Query("testnet"),
):
    client.topup_sandbox(amount=amount, network=network)
    return await client.get_wallet(network)


@app.get("/api/quote", response_model=TradeQuote)
async def quote(
    netuid: int = Query(..., ge=0),
    amountTao: float = Query(..., gt=0, le=TAO_SUPPLY),
    maxSlippagePct: float = Query(0.5, gt=0, le=20),
    slices: Optional[int] = Query(None, ge=1, le=200),
    network: NetworkId = Query("finney"),
):
    return await engine.get_quote(network, netuid, amountTao, maxSlippagePct, slices)


@app.post("/api/twap", response_model=Job)
async def submit_twap(req: TwapRequest):
    return await engine.submit_twap(req)


@app.get("/api/watchers", response_model=list[Watcher])
async def list_watchers(network: Optional[NetworkId] = Query(None)):
    return storage.list_watchers(network=network, wallet_key=client.wallet_key)


@app.post("/api/watchers", response_model=Watcher)
async def create_watcher(req: WatcherCreate):
    return await engine.create_watcher(req)


@app.post("/api/watchers/{watcher_id}/pause", response_model=Watcher)
async def pause_watcher(watcher_id: str):
    if not storage.owns("watchers", watcher_id, client.wallet_key):
        raise HTTPException(status_code=404, detail="Watcher not found")
    w = storage.update_watcher_status(watcher_id, "paused")
    if not w:
        raise HTTPException(status_code=404, detail="Watcher not found")
    return w


@app.post("/api/watchers/{watcher_id}/resume", response_model=Watcher)
async def resume_watcher(watcher_id: str):
    if not storage.owns("watchers", watcher_id, client.wallet_key):
        raise HTTPException(status_code=404, detail="Watcher not found")
    w = storage.update_watcher_status(watcher_id, "watching")
    if not w:
        raise HTTPException(status_code=404, detail="Watcher not found")
    return w


@app.delete("/api/watchers/{watcher_id}")
async def delete_watcher(watcher_id: str):
    if not storage.owns("watchers", watcher_id, client.wallet_key):
        raise HTTPException(status_code=404, detail="Watcher not found")
    deleted = storage.delete_watcher(watcher_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Watcher not found")
    return {"deleted": True, "id": watcher_id}


@app.post("/api/rebalance/plan", response_model=RebalancePlan)
async def preview_rebalance(req: RebalancePlanRequest):
    return await engine.build_rebalance_plan(req)


@app.post("/api/rebalance", response_model=Job)
async def execute_rebalance(req: RebalanceExecuteRequest):
    return await engine.submit_rebalance(req)


@app.get("/api/jobs", response_model=list[Job])
async def list_jobs(
    status: Optional[str] = Query(None),
    network: Optional[NetworkId] = Query(None),
):
    return await engine.recheck_paused(storage.list_jobs(status=status, network=network, wallet_key=client.wallet_key))


@app.get("/api/jobs/{job_id}", response_model=Job)
async def get_job(job_id: str):
    if not storage.owns("jobs", job_id, client.wallet_key):
        raise HTTPException(status_code=404, detail="Job not found")
    job = storage.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return (await engine.recheck_paused([job]))[0]


@app.post("/api/jobs/{job_id}/pause", response_model=Job)
async def pause_job(job_id: str):
    if not storage.owns("jobs", job_id, client.wallet_key):
        raise HTTPException(status_code=404, detail="Job not found")
    job = storage.get_job(job_id)
    if job and job.status == "running":  # It may have finished since the page was drawn
        job = storage.update_job_status(job_id, "paused", pause_reason=PAUSED_BY_USER)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/api/jobs/{job_id}/resume", response_model=Job)
async def resume_job(job_id: str):
    if not storage.owns("jobs", job_id, client.wallet_key):
        raise HTTPException(status_code=404, detail="Job not found")
    job = storage.update_job_status(job_id, "running", pause_reason=None)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    engine.wake()
    return job


@app.post("/api/jobs/{job_id}/abort", response_model=Job)
async def abort_job(job_id: str):
    if not storage.owns("jobs", job_id, client.wallet_key):
        raise HTTPException(status_code=404, detail="Job not found")
    job = storage.get_job(job_id)
    if job and job.status in ("running", "paused"):  # It may have finished since the page was drawn
        job = storage.update_job_status(job_id, "aborted", pause_reason="Aborted by operator.")
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job
