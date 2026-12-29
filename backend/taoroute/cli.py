from __future__ import annotations

import asyncio
import os
import sys
from contextlib import contextmanager
from typing import Optional

import typer
import uvicorn
from rich.console import Console
from rich.markup import escape
from rich.table import Table

from . import keystore
from .config import BLOCK_SECONDS
from .engine import ExecutionEngine
from .errors import LexemeError, WalletError
from .models import (
    Job,
    RebalanceExecuteRequest,
    TargetWeight,
    TwapRequest,
    ValidatorChangeRequest,
    WatcherCreate,
)
from .storage import Storage
from .subtensor_client import SubtensorClient

app = typer.Typer(help="Lexeme — Non-custodial Bittensor dTAO execution router, TWAP & rebalancer.")
twap_app = typer.Typer(help="Execute or dry-run slippage-capped TWAP orders.")
wallet_app = typer.Typer(help="Create or inspect local non-custodial Bittensor SR25519 wallets.")
app.add_typer(twap_app, name="twap")
app.add_typer(wallet_app, name="wallet")

console = Console()


@contextmanager
def _friendly_errors():
    try:
        yield
    except LexemeError as exc:
        console.print(f"[red]{exc}[/red]")
        raise typer.Exit(1)


def _run(coro):
    with _friendly_errors():
        return asyncio.run(coro)


def _new_passphrase() -> str:
    configured = os.getenv("LEXEME_WALLET_PASSPHRASE")
    if configured:
        return configured
    if not sys.stdin.isatty():
        # Some Git Bash windows are not real consoles, and a hidden prompt would hang there.
        raise WalletError(
            "This terminal cannot hide typing. Use PowerShell or the VS Code terminal, or set LEXEME_WALLET_PASSPHRASE."
        )
    return typer.prompt(
        f"New passphrase (at least {keystore.MIN_PASSPHRASE_LENGTH} characters)", hide_input=True, confirmation_prompt=True
    )


def _make_engine() -> tuple[SubtensorClient, Storage, ExecutionEngine]:
    s = Storage()
    c = SubtensorClient(storage=s)
    return c, s, ExecutionEngine(c, s)


@app.command()
def pools(
    network: str = typer.Option("finney", "--network", "-n", help="finney or testnet"),
    size: float = typer.Option(50.0, "--size", help="Trade size in TAO for slippage preview"),
    limit: int = typer.Option(20, "--limit", "-l", help="How many pools to show, deepest first"),
):
    """Inspect live Bittensor dTAO subnet pools, slippage, and Net APY."""
    client, _, engine = _make_engine()

    async def run():
        status = await client.get_status(network)  # type: ignore[arg-type]
        await client.refresh_market_stats(network)  # type: ignore[arg-type]
        pool_list = await client.get_pools(network)  # type: ignore[arg-type]
        return status, pool_list

    status, pool_list = _run(run())
    table = Table(
        title=f"Lexeme Live Pools — {network} (Block #{status.currentBlock:,} · {'LIVE RPC' if all(p.source == 'live' for p in pool_list) else 'SAMPLE PRICES, RPC UNREACHABLE'})"
    )
    table.add_column("Subnet", style="bold")
    table.add_column("Alpha Price", justify="right")
    table.add_column("TAO Liquidity", justify="right")
    table.add_column("Net APY", justify="right")
    table.add_column(f"Cost ({size:g} TAO)", justify="right")
    table.add_column("TAO Lost", justify="right")
    table.add_column("Slices", justify="right")

    from .amm import quote_trade

    locked = sum(not p.stakingOpen for p in pool_list)
    pool_list = sorted((p for p in pool_list if p.stakingOpen), key=lambda p: -p.liquidityTao)
    for p in pool_list[: max(1, limit)]:
        q = quote_trade(p, size)
        table.add_row(
            f"SN{p.netuid} {escape(p.name)}".strip(),  # Names come from the chain, so they may contain markup
            f"{p.alphaPrice:.5f} TAO",
            f"{p.liquidityTao:,.1f} TAO",
            "-" if p.netApy is None else f"{p.netApy:.1f}%",
            f"-{q.costPct:.2f}%",
            f"{q.costTao:.2f} TAO",
            str(q.slices),
        )
    console.print(table)
    if len(pool_list) > limit:
        console.print(f"[dim]Showing {limit} of {len(pool_list)} subnets. Use --limit to see more.[/dim]")
    if locked:
        console.print(f"[dim]{locked} more are not open for staking.[/dim]")


@app.command()
def validators(
    netuid: int = typer.Option(..., "--netuid"),
    network: str = typer.Option("finney", "--network", "-n", help="finney or testnet"),
    limit: int = typer.Option(15, "--limit", "-l"),
):
    """List who you can stake with on a subnet, and what they paid over the last 7 days, after their take."""
    client, _, _ = _make_engine()
    found = _run(client.get_validators(network, netuid))  # type: ignore[arg-type]
    if not found:
        console.print(f"[yellow]No validator on SN{netuid} is paying stakers right now.[/yellow]")
        return
    table = Table(title=f"Validators on SN{netuid}, {network}")
    for column, justify in (("Validator", "left"), ("Net APY", "right"), ("Days paid", "right"), ("Take", "right"), ("Share of stake", "right"), ("Hotkey", "left")):
        table.add_column(column, justify=justify, no_wrap=column == "Hotkey")  # type: ignore[arg-type]
    for v in found[: max(1, limit)]:
        name = escape(v.name) or "(no name)"
        table.add_row(
            f"[bold green]{name} (recommended)[/bold green]" if v.recommended else name,
            "-" if v.netApy is None else f"{v.netApy:.1f}%",
            f"{v.daysPaid} of {v.apyDays}" if v.apyDays and v.daysPaid is not None else "-",
            f"{v.takePct:g}%",
            f"{v.sharePct:.1f}%",
            v.hotkey,
        )
    console.print(table)


@app.command("change-validator")
def change_validator(
    netuid: int = typer.Option(..., "--netuid"),
    to: Optional[str] = typer.Option(None, "--to", help="Hotkey to move to. The recommended validator if left out"),
    origin: Optional[str] = typer.Option(None, "--from", help="Hotkey to move from, if your stake is with several"),
    network: str = typer.Option("testnet", "--network"),
    dry_run: bool = typer.Option(True, "--dry-run/--live"),
):
    """Move your stake on a subnet to another validator without unstaking it."""
    _, _, engine = _make_engine()
    job = _run(
        engine.submit_validator_change(
            ValidatorChangeRequest(network=network, netuid=netuid, toHotkey=to, fromHotkey=origin, dryRun=dry_run)  # type: ignore[arg-type]
        )
    )
    console.print(f"[bold green]Created Job {job.label}[/bold green] ({job.amountTao} TAO on SN{netuid}, status={job.status})")
    console.print(f"  Moving to {escape(job.validatorName) or 'an unnamed validator'} ({job.validatorHotkey})")
    console.print("  Nothing is sold, so there is no slippage. The network fee is about 0.0004 TAO.")
    _print_notes(job)


@app.command()
def quote(
    netuid: int = typer.Option(1, "--netuid"),
    amount: float = typer.Option(50.0, "--amount"),
    max_slippage: float = typer.Option(0.5, "--max-slippage"),
    network: str = typer.Option("finney", "--network"),
):
    """What a trade costs, and the slices it takes to stay under a slippage cap."""
    client, _, engine = _make_engine()

    async def run():
        await client.refresh_market_stats(network)  # type: ignore[arg-type]
        return await engine.get_quote(network, netuid, amount, max_slippage)  # type: ignore[arg-type]

    q = _run(run())
    console.print(f"[bold]SN{q.netuid} Quote ({q.amountTao} TAO on {network})[/bold]")
    console.print(f"  Pool Depth:      {q.liquidityTao:,.2f} TAO  (Alpha Spot: {q.alphaPrice:.6f} TAO)")
    console.print(f"  Whole Order:     [bold]-{q.costPct:.2f}%[/bold], {q.costTao:.2f} TAO lost to slippage and the swap fee if nobody else trades")
    console.print(f"  Each Slice:      -{q.slicePct:.2f}% slippage ({q.slices} x {q.sliceTao:.2f} TAO)")
    if q.breakEvenDays is not None and q.effectiveNetApy is not None:
        console.print(f"  Break-Even:      {q.breakEvenDays:.1f} days  (Effective Net APY: {q.effectiveNetApy:.1f}%)")


def _blocks(hours: float) -> int:
    return max(1, round(hours * 3600 / BLOCK_SECONDS))


PLAY_MONEY = "  The sandbox is selected, so this is play money. Nothing is sent to the chain."


def _print_notes(job: Job) -> None:
    if not job.dryRun and not job.walletKey.startswith("local:"):
        console.print(PLAY_MONEY)
    if job.dryRun and job.pauseReason:
        console.print(f"[yellow]  This would not go through: {escape(job.pauseReason)}[/yellow]")


def _print_limit(job: Job) -> None:
    if job.priceLimit is None:
        return
    side = "below" if job.action == "Unstake" else "above"
    after = "are sent anyway" if job.onExpiry == "send" else "are not sent"
    console.print(f"  Slices that would push the price {side} {job.priceLimit:.6g} TAO wait. When the time runs out, they {after}.")
    if job.dryRun:
        console.print(f"  {len(job.log)} of {job.totalSlices} slices fit your limit now.")


@twap_app.command("stake")
def twap_stake(
    netuid: int = typer.Option(..., "--netuid"),
    amount: float = typer.Option(..., "--amount"),
    slices: Optional[int] = typer.Option(None, "--slices"),
    max_slippage: float = typer.Option(0.5, "--max-slippage"),
    interval: int = typer.Option(5, "--interval", help="Blocks between slices"),
    network: str = typer.Option("testnet", "--network"),
    validator: Optional[str] = typer.Option(None, "--validator", help="Validator hotkey. See: lexeme validators"),
    price_limit: Optional[float] = typer.Option(None, "--price-limit", help="Send a slice only while the price stays within this % of where it started"),
    expires: float = typer.Option(24.0, "--expires", help="With a price limit, hours to keep trying"),
    send_rest: bool = typer.Option(False, "--send-rest", help="When that time runs out, send the rest at any price instead of stopping"),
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
        hotkeySs58=validator,
        priceLimitPct=price_limit,
        expireBlocks=_blocks(expires),
        onExpiry="send" if send_rest else "stop",
    )
    job = _run(engine.submit_twap(req))
    console.print(
        f"[bold green]Created TWAP Job {job.label}[/bold green] "
        f"({job.action} {job.amountTao} TAO on SN{netuid}, {job.totalSlices} slices, status={job.status})"
    )
    _print_limit(job)
    if job.validatorHotkey:
        console.print(f"  Staking with {escape(job.validatorName) or 'an unnamed validator'} ({job.validatorHotkey})")
    else:
        console.print("[yellow]  No validator on this subnet is paying stakers right now, so this stake may earn nothing.[/yellow]")
    _print_notes(job)


@twap_app.command("unstake")
def twap_unstake(
    netuid: int = typer.Option(..., "--netuid"),
    amount: float = typer.Option(..., "--amount"),
    slices: Optional[int] = typer.Option(None, "--slices"),
    max_slippage: float = typer.Option(0.5, "--max-slippage"),
    interval: int = typer.Option(5, "--interval", help="Blocks between slices"),
    network: str = typer.Option("testnet", "--network"),
    price_limit: Optional[float] = typer.Option(None, "--price-limit", help="Send a slice only while the price stays within this % of where it started"),
    expires: float = typer.Option(24.0, "--expires", help="With a price limit, hours to keep trying"),
    send_rest: bool = typer.Option(False, "--send-rest", help="When that time runs out, send the rest at any price instead of stopping"),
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
        priceLimitPct=price_limit,
        expireBlocks=_blocks(expires),
        onExpiry="send" if send_rest else "stop",
    )
    job = _run(engine.submit_twap(req))
    console.print(
        f"[bold green]Created TWAP Job {job.label}[/bold green] "
        f"({job.action} {job.amountTao} TAO on SN{netuid}, {job.totalSlices} slices, status={job.status})"
    )
    _print_limit(job)
    _print_notes(job)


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
    w = _run(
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
    console.print(f"[bold green]Created Watcher {w.label}[/bold green] ({w.kind} SN{w.netuid} @ {w.targetPrice} TAO)")
    if not dry_run and not engine.client.wallet_key.startswith("local:"):
        console.print(PLAY_MONEY)


@app.command()
def rebalance(
    targets: str = typer.Option("1:40,64:35,18:25", "--targets", help="Comma-separated netuid:pct pairs"),
    max_slippage: float = typer.Option(0.5, "--max-slippage"),
    network: str = typer.Option("testnet", "--network"),
    dry_run: bool = typer.Option(True, "--dry-run/--live"),
):
    """Plan and execute a multi-subnet rebalance."""
    _, _, engine = _make_engine()
    parsed = []
    for pair in targets.split(","):
        nid_s, pct_s = pair.strip().split(":")
        parsed.append(TargetWeight(netuid=int(nid_s), pct=float(pct_s)))
    job = _run(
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
        f"[bold green]Created Rebalance Job {job.label}[/bold green] "
        f"(moving {job.amountTao} TAO across {job.totalSlices} slices, status={job.status})"
    )
    _print_notes(job)


@app.command()
def jobs():
    """List recent TWAP, Limit, and Rebalance jobs."""
    _, storage, _ = _make_engine()
    all_jobs = storage.list_jobs()
    table = Table(title="Lexeme Jobs")
    table.add_column("ID", style="bold")
    table.add_column("Wallet")
    table.add_column("Type")
    table.add_column("Subnets")
    table.add_column("Network")
    table.add_column("Progress")
    table.add_column("Status")
    for j in all_jobs:
        table.add_row(
            j.label,
            j.walletKey.removeprefix("local:"),
            f"{j.type} ({j.action})",
            ", ".join(f"SN{n}" for n in j.netuids),
            j.network,
            f"{len(j.log)}/{j.totalSlices}",
            "waiting for price" if j.waitingForPrice else j.status,
        )
    console.print(table)


@wallet_app.command("create")
def wallet_create(
    name: str = typer.Option("main", "--name", "-n", help="Local wallet name under ~/.bittensor/wallets/"),
    mnemonic: Optional[str] = typer.Option(None, "--mnemonic", help="Optional 12-word mnemonic to import"),
):
    """Generate (or import) a real Bittensor SR25519 coldkey stored locally in ~/.bittensor/wallets/."""
    try:
        from substrateinterface import Keypair  # type: ignore
    except ImportError:
        console.print("[red]substrate-interface is not installed: pip install substrate-interface[/red]")
        raise typer.Exit(1)

    phrase = mnemonic.strip() if mnemonic else Keypair.generate_mnemonic()
    kp = Keypair.create_from_mnemonic(phrase, ss58_format=42)
    with _friendly_errors():
        wallet_dir = keystore.save_new_key(name, phrase, kp.ss58_address, kp.public_key, _new_passphrase())

    console.print(f"[bold green]Created local Bittensor coldkey '{name}'[/bold green]")
    console.print(f"  Path:         {wallet_dir}")
    console.print(f"  SS58 Address: [bold cyan]{kp.ss58_address}[/bold cyan]")
    if not mnemonic:
        console.print(f"  Mnemonic:     [yellow]{phrase}[/yellow]")
        console.print("  [dim]Write this down now. It is the only way to recover the wallet if you lose the passphrase.[/dim]")


@wallet_app.command("encrypt")
def wallet_encrypt(name: str = typer.Option("main", "--name", "-n", help="Wallet with an unencrypted Lexeme key")):
    """Encrypt a key file made by an older version of Lexeme."""
    with _friendly_errors():
        keystore.encrypt_existing_key(name, _new_passphrase())
    console.print(f"[bold green]'{name}' is now encrypted.[/bold green] Unlock it when starting `lexeme serve` or in the web terminal.")


@wallet_app.command("list")
def wallet_list():
    """List local coldkeys discovered in ~/.bittensor/wallets/ and show the active wallet."""
    from .subtensor_client import discover_local_wallets

    client, _, _ = _make_engine()
    found = discover_local_wallets()
    active_label = (
        f"Local Coldkey ({client._selected_wallet_name})"
        if client._wallet_mode == "local"
        else "Sandbox (play money)"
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
        console.print("[bold green]Active wallet set to the sandbox (play money)[/bold green]")
        return

    found = discover_local_wallets()
    match = next((w for w in found if w.name == name), None)
    if not match:
        available = ", ".join(w.name for w in found) or "none"
        console.print(f"[red]Local wallet '{name}' not found in ~/.bittensor/wallets/ (available: {available})[/red]")
        raise typer.Exit(1)

    client.select_wallet("local", match.name)
    console.print(f"[bold green]Active wallet set to local coldkey '{match.name}'[/bold green] ({match.fullAddress})")


@app.command("mcp")
def mcp_server(
    live_limit: Optional[float] = typer.Option(
        None, "--live-limit", min=0.0001, help="Let the assistant place real orders, up to this much TAO in 24 hours"
    ),
    setup: bool = typer.Option(False, "--setup", help="Show how to connect an assistant, then exit"),
):
    """Let an AI assistant use Lexeme. It gets quotes and dry runs, and cannot trade unless you set a limit."""
    try:
        from .assistant import build_server, setup_text
    except ImportError:
        typer.echo("The assistant needs a package that is not installed yet. Run: pip install -e ./backend", err=True)
        raise typer.Exit(1)
    if setup or sys.stdin.isatty():  # Assistants start this themselves and talk to it through stdin.
        typer.echo(setup_text(live_limit))
        return
    client, storage, engine = _make_engine()
    build_server(client, storage, engine, live_limit).run("stdio")


@app.command()
def serve(
    host: str = typer.Option("127.0.0.1", "--host"),
    port: int = typer.Option(8000, "--port"),
    access_log: bool = typer.Option(True, "--access-log/--no-access-log", help="Print every request"),
):
    """Start the local Lexeme FastAPI + execution daemon server."""
    from .api import client

    name = client._selected_wallet_name
    if client._wallet_mode == "local" and client.key_status(name) == "locked":
        passphrase = os.getenv("LEXEME_WALLET_PASSPHRASE", "")
        if not passphrase and sys.stdin.isatty():
            passphrase = typer.prompt(f"Passphrase for '{name}' (Enter to unlock later)", default="", hide_input=True, show_default=False)
        if passphrase:
            with _friendly_errors():
                client.unlock_wallet(name, passphrase)
    elif client._wallet_mode == "local" and client.key_status(name) == "plaintext":
        console.print(f"[yellow]The key for '{name}' is not encrypted. Run: lexeme wallet encrypt --name {name}[/yellow]")

    uvicorn.run("taoroute.api:app", host=host, port=port, reload=False, access_log=access_log)
