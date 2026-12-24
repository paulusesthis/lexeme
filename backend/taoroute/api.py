from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .config import NetworkId
from .engine import ExecutionEngine
from .models import (
    Job,
    NetworkStatus,
    PoolStats,
    RebalanceExecuteRequest,
    RebalancePlan,
    RebalancePlanRequest,
    SubnetPool,
    TradeQuote,
    TwapRequest,
    WalletSelectRequest,
    WalletState,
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
    try:
        yield
    finally:
        await engine.stop()


app = FastAPI(
    title="Lexeme API",
    version="0.1.0",
    description="Non-custodial Bittensor dTAO execution router, slippage-capped TWAP, limit watcher, and basket rebalancer.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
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
    return await client.get_pools(network)


@app.get("/api/wallet", response_model=WalletState)
async def wallet(network: NetworkId = Query("testnet")):
    return await client.get_wallet(network)


@app.post("/api/wallet/select", response_model=WalletState)
async def select_wallet(req: WalletSelectRequest, network: NetworkId = Query("testnet")):
    client.select_wallet(req.mode, req.walletName)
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
    client.topup_sandbox(amount=amount)
    return await client.get_wallet(network)


@app.get("/api/quote", response_model=TradeQuote)
async def quote(
    netuid: int = Query(..., ge=0),
    amountTao: float = Query(..., gt=0),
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
    w = storage.update_watcher_status(watcher_id, "paused")
    if not w:
        raise HTTPException(status_code=404, detail="Watcher not found")
    return w


@app.post("/api/watchers/{watcher_id}/resume", response_model=Watcher)
async def resume_watcher(watcher_id: str):
    w = storage.update_watcher_status(watcher_id, "watching")
    if not w:
        raise HTTPException(status_code=404, detail="Watcher not found")
    return w


@app.delete("/api/watchers/{watcher_id}")
async def delete_watcher(watcher_id: str):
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
    return storage.list_jobs(status=status, network=network, wallet_key=client.wallet_key)


@app.get("/api/jobs/{job_id}", response_model=Job)
async def get_job(job_id: str):
    job = storage.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/api/jobs/{job_id}/pause", response_model=Job)
async def pause_job(job_id: str):
    job = storage.update_job_status(job_id, "paused", pause_reason="Paused by operator.")
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/api/jobs/{job_id}/resume", response_model=Job)
async def resume_job(job_id: str):
    job = storage.update_job_status(job_id, "running", pause_reason=None)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/api/jobs/{job_id}/abort", response_model=Job)
async def abort_job(job_id: str):
    job = storage.update_job_status(job_id, "aborted", pause_reason="Aborted by operator.")
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job
