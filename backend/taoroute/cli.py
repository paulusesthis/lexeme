from __future__ import annotations

import asyncio
from typing import Optional

import typer
import uvicorn
from rich.console import Console
from rich.table import Table

from .config import NetworkId
from .engine import ExecutionEngine
from .models import RebalanceExecuteRequest, TargetWeight, TwapRequest, WatcherCreate
from .storage import Storage
from .subtensor_client import SubtensorClient

app = typer.Typer(help="Lexeme — Non-custodial Bittensor dTAO execution router, TWAP & rebalancer.")
twap_app = typer.Typer(help="Execute or dry-run slippage-capped TWAP orders.")
wallet_app = typer.Typer(help="Create or inspect local non-custodial Bittensor SR25519 wallets.")
app.add_typer(twap_app, name="twap")
app.add_typer(wallet_app, name="wallet")

console = Console()


def _make_engine() -> tuple[SubtensorClient, Storage, ExecutionEngine]:
    s = Storage()
    c = SubtensorClient(storage=s)
    return c, s, ExecutionEngine(c, s)


@app.command()
def pools(
    network: str = typer.Option("finney", "--network", "-n", help="finney or testnet"),
    size: float = typer.Option(50.0, "--size", help="Trade size in TAO for slippage preview"),
):
    """Inspect live Bittensor dTAO subnet pools, slippage, and Net APY."""
    client, _, engine = _make_engine()

    async def run():
        status = await client.get_status(network)  # type: ignore[arg-type]
        pool_list = await client.get_pools(network)  # type: ignore[arg-type]
        return status, pool_list

    status, pool_list = asyncio.run(run())
    table = Table(
        title=f"Lexeme Live Pools — {network} (Block #{status.currentBlock:,} · {'LIVE RPC' if status.connected else 'FALLBACK'})"
    )
    table.add_column("Subnet", style="bold")
    table.add_column("Alpha Price", justify="right")
    table.add_column("TAO Liquidity", justify="right")
    table.add_column("Net APY", justify="right")
    table.add_column(f"Instant ({size:g} TAO)", justify="right", style="red")
    table.add_column("TWAP Est.", justify="right", style="green")
    table.add_column("TAO Saved", justify="right", style="bold green")

    from .amm import quote_trade

    for p in pool_list[:12]:
        q = quote_trade(p, size)
        table.add_row(
            f"SN{p.netuid} {p.name}",
            f"{p.alphaPrice:.5f} TAO",
            f"{p.liquidityTao:,.1f} TAO",
            f"{p.netApy:.1f}%",
            f"-{q.instantPct:.2f}%",
            f"-{q.twapPct:.2f}% ({q.slices}x)",
            f"+{q.savedTao:.2f} TAO",
        )
    console.print(table)


@app.command()
def quote(
    netuid: int = typer.Option(1, "--netuid"),
    amount: float = typer.Option(50.0, "--amount"),
    max_slippage: float = typer.Option(0.5, "--max-slippage"),
    network: str = typer.Option("finney", "--network"),
):
    """Compare instant swap vs. slippage-capped TWAP for a single trade."""
    _, _, engine = _make_engine()
    q = asyncio.run(engine.get_quote(network, netuid, amount, max_slippage))  # type: ignore[arg-type]
    console.print(f"[bold]SN{q.netuid} Quote ({q.amountTao} TAO on {network})[/bold]")
    console.print(f"  Pool Depth:      {q.liquidityTao:,.2f} TAO  (Alpha Spot: {q.alphaPrice:.6f} TAO)")
    console.print(f"  Instant Swap:    [red]-{q.instantPct:.2f}%[/red]")
    console.print(f"  TWAP ({q.slices} slices): [green]-{q.twapPct:.2f}%[/green] ({q.sliceTao:.2f} TAO / slice)")
    console.print(f"  Slippage Saved:  [bold green]+{q.savedTao:.3f} TAO (+{q.savedPct:.2f}%)[/bold green]")
    console.print(f"  Break-Even:      {q.breakEvenDays:.1f} days  (Effective Net APY: {q.effectiveNetApy:.1f}%)")


@twap_app.command("stake")
def twap_stake(
    netuid: int = typer.Option(..., "--netuid"),
    amount: float = typer.Option(..., "--amount"),
    slices: Optional[int] = typer.Option(None, "--slices"),
    max_slippage: float = typer.Option(0.5, "--max-slippage"),
    interval: int = typer.Option(10, "--interval", help="Blocks between slices"),
    network: str = typer.Option("testnet", "--network"),
    dry_run: bool = typer.Option(True, "--dry-run/--live"),
):
    """Submit a slippage-capped TWAP stake order."""
    _, _, engine = _make_engine()
    req = TwapRequest(
        network=network,  # type: ignore[arg-type]
        direction="stake",
        netuid=netuid,
        amountTao=amount,
        slices=slices,
        maxSlippagePct=max_slippage,
        intervalBlocks=interval,
        dryRun=dry_run,
    )
    job = asyncio.run(engine.submit_twap(req))
    console.print(
        f"[bold green]Created TWAP Job {job.id}[/bold green] "
        f"({job.action} {job.amountTao} TAO on SN{netuid}, {job.totalSlices} slices, status={job.status})"
    )


@twap_app.command("unstake")
def twap_unstake(
    netuid: int = typer.Option(..., "--netuid"),
    amount: float = typer.Option(..., "--amount"),
    slices: Optional[int] = typer.Option(None, "--slices"),
    max_slippage: float = typer.Option(0.5, "--max-slippage"),
    interval: int = typer.Option(10, "--interval"),
    network: str = typer.Option("testnet", "--network"),
    dry_run: bool = typer.Option(True, "--dry-run/--live"),
):
    """Submit a slippage-capped TWAP unstake order."""
    _, _, engine = _make_engine()
    req = TwapRequest(
        network=network,  # type: ignore[arg-type]
        direction="unstake",
        netuid=netuid,
        amountTao=amount,
        slices=slices,
        maxSlippagePct=max_slippage,
        intervalBlocks=interval,
        dryRun=dry_run,
    )
    job = asyncio.run(engine.submit_twap(req))
    console.print(
        f"[bold green]Created TWAP Job {job.id}[/bold green] "
        f"({job.action} {job.amountTao} TAO on SN{netuid}, {job.totalSlices} slices, status={job.status})"
    )


@app.command()
def limit(
    netuid: int = typer.Option(..., "--netuid"),
    kind: str = typer.Option("limit-stake", "--kind", help="limit-stake | take-profit | stop-loss"),
    target: float = typer.Option(..., "--target", help="Trigger Alpha price in TAO"),
    amount: float = typer.Option(..., "--amount"),
    max_slippage: float = typer.Option(0.5, "--max-slippage"),
    network: str = typer.Option("testnet", "--network"),
    dry_run: bool = typer.Option(True, "--dry-run/--live"),
):
    """Register a local non-custodial price watcher."""
    _, _, engine = _make_engine()
    w = asyncio.run(
        engine.create_watcher(
            WatcherCreate(
                network=network,  # type: ignore[arg-type]
                kind=kind,  # type: ignore[arg-type]
                netuid=netuid,
                targetPrice=target,
                amountTao=amount,
                maxSlippagePct=max_slippage,
                dryRun=dry_run,
            )
        )
    )
    console.print(f"[bold green]Created Watcher {w.id}[/bold green] ({w.kind} SN{w.netuid} @ {w.targetPrice} TAO)")


@app.command()
def rebalance(
    targets: str = typer.Option("1:40,64:35,18:25", "--targets", help="Comma-separated netuid:pct pairs"),
    max_slippage: float = typer.Option(0.5, "--max-slippage"),
    network: str = typer.Option("testnet", "--network"),
    dry_run: bool = typer.Option(True, "--dry-run/--live"),
):
    """Plan and execute a low-slippage multi-subnet basket rebalance."""
    _, _, engine = _make_engine()
    parsed = []
    for pair in targets.split(","):
        nid_s, pct_s = pair.strip().split(":")
        parsed.append(TargetWeight(netuid=int(nid_s), pct=float(pct_s)))
    job = asyncio.run(
        engine.submit_rebalance(
            RebalanceExecuteRequest(
                network=network,  # type: ignore[arg-type]
                targets=parsed,
                maxSlippagePct=max_slippage,
                dryRun=dry_run,
            )
        )
    )
    console.print(
        f"[bold green]Created Rebalance Job {job.id}[/bold green] "
        f"(moving {job.amountTao} TAO across {job.totalSlices} slices, status={job.status})"
    )


@app.command()
def jobs():
    """List recent TWAP, Limit, and Rebalance jobs."""
    _, storage, _ = _make_engine()
    all_jobs = storage.list_jobs()
    table = Table(title="Lexeme Jobs")
    table.add_column("ID", style="bold")
    table.add_column("Type")
    table.add_column("Subnets")
    table.add_column("Network")
    table.add_column("Progress")
    table.add_column("Status")
    for j in all_jobs:
        table.add_row(
            j.id,
            f"{j.type} ({j.action})",
            ", ".join(f"SN{n}" for n in j.netuids),
            j.network,
            f"{len(j.log)}/{j.totalSlices}",
            j.status,
        )
    console.print(table)


@wallet_app.command("create")
def wallet_create(
    name: str = typer.Option("main", "--name", "-n", help="Local wallet name under ~/.bittensor/wallets/"),
    mnemonic: Optional[str] = typer.Option(None, "--mnemonic", help="Optional 12-word mnemonic to import"),
):
    """Generate (or import) a real Bittensor SR25519 coldkey stored locally in ~/.bittensor/wallets/."""
    import json
    import os
    from pathlib import Path

    try:
        from substrateinterface import Keypair  # type: ignore
    except ImportError:
        console.print("[red]substrate-interface is not installed in this venv. Use backend/.venv312.[/red]")
        raise typer.Exit(1)

    phrase = mnemonic.strip() if mnemonic else Keypair.generate_mnemonic()
    kp = Keypair.create_from_mnemonic(phrase, ss58_format=42)
    wallet_dir = Path(os.path.expanduser(f"~/.bittensor/wallets/{name}"))
    wallet_dir.mkdir(parents=True, exist_ok=True)

    pub_payload = {
        "accountId": "0x" + kp.public_key.hex(),
        "publicKey": "0x" + kp.public_key.hex(),
        "ss58Address": kp.ss58_address,
    }
    (wallet_dir / "coldkeypub.txt").write_text(json.dumps(pub_payload, indent=2), encoding="utf-8")
    (wallet_dir / "coldkey.lexeme.json").write_text(
        json.dumps({"ss58Address": kp.ss58_address, "mnemonic": phrase}, indent=2),
        encoding="utf-8",
    )

    console.print(f"[bold green]Created local Bittensor coldkey '{name}'[/bold green]")
    console.print(f"  Path:         {wallet_dir}")
    console.print(f"  SS58 Address: [bold cyan]{kp.ss58_address}[/bold cyan]")
    if not mnemonic:
        console.print(f"  Mnemonic:     [yellow]{phrase}[/yellow]")
        console.print("  [dim]Save this mnemonic safely. Keys stay 100% local on your machine.[/dim]")


@wallet_app.command("list")
def wallet_list():
    """List local coldkeys discovered in ~/.bittensor/wallets/ and show the active wallet."""
    from .subtensor_client import discover_local_wallets

    client, _, _ = _make_engine()
    found = discover_local_wallets()
    active_label = (
        f"Local Coldkey ({client._selected_wallet_name})"
        if client._wallet_mode == "local"
        else "Testnet Sandbox"
    )
    console.print(f"[bold]Active wallet:[/bold] {active_label}\n")
    if not found:
        console.print("No local wallets found in ~/.bittensor/wallets/. Run: lexeme wallet create --name main")
        return
    table = Table(title="Local Bittensor Wallets")
    table.add_column("Name", style="bold")
    table.add_column("SS58 Address")
    table.add_column("Active")
    table.add_column("Path", style="dim")
    for w in found:
        is_active = client._wallet_mode == "local" and client._selected_wallet_name == w.name
        table.add_row(w.name, w.fullAddress, "[green]● active[/green]" if is_active else "", w.path)
    console.print(table)


@wallet_app.command("use")
def wallet_use(
    name: str = typer.Argument(..., help="Local coldkey name (e.g. 'main') or 'sandbox'"),
):
    """Select the active wallet for CLI, SDK, and Web Terminal execution."""
    from .subtensor_client import discover_local_wallets

    client, _, _ = _make_engine()
    if name.lower() == "sandbox":
        client.select_wallet("sandbox")
        console.print("[bold green]Active wallet set to Testnet Sandbox[/bold green]")
        return

    found = discover_local_wallets()
    match = next((w for w in found if w.name == name), None)
    if not match:
        available = ", ".join(w.name for w in found) or "none"
        console.print(f"[red]Local wallet '{name}' not found in ~/.bittensor/wallets/ (available: {available})[/red]")
        raise typer.Exit(1)

    client.select_wallet("local", match.name)
    console.print(f"[bold green]Active wallet set to local coldkey '{match.name}'[/bold green] ({match.fullAddress})")


@app.command()
def serve(
    host: str = typer.Option("127.0.0.1", "--host"),
    port: int = typer.Option(8000, "--port"),
):
    """Start the local Lexeme FastAPI + execution daemon server."""
    uvicorn.run("taoroute.api:app", host=host, port=port, reload=False)
