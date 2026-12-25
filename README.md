# Lexeme

**Non-Custodial Bittensor dTAO Execution Router: Slippage-Capped TWAP, Limit Watchers & Multi-Subnet Basket Rebalancer.**

Lexeme is a local-first execution terminal, CLI, and Python SDK built specifically for Bittensor's **Dynamic TAO (dTAO)** subnet AMM pools. It lets delegators, validators, and subnet treasury operators move size across subnets with minimal price impact while keeping full custody of their coldkey.

**[Watch the Product Demo Video](https://www.youtube.com/watch?v=VfdHOmC1_KE)**

![Lexeme Landing Terminal](docs/images/landing.png)

---

## Why Lexeme? (The dTAO Execution Problem)

Under Bittensor dTAO, every subnet operates a constant-product AMM pool (`SubnetTAO × SubnetAlphaIn = k`). While this creates market-driven emissions, it introduces real execution friction for anyone moving meaningful capital:

- **Severe Instant Slippage:** Staking or unstaking size in a single block moves the pool price against you, often erasing weeks of staking APY in one transaction.
- **No Native Conditional Orders:** Subtensor has no built-in Limit Stake, Take-Profit, or Stop-Loss orders, forcing delegators to watch subnet Alpha prices manually.
- **Manual Multi-Subnet Rebalancing:** Reweighting a portfolio across multiple subnets requires calculating drift, sequencing unstakes or moves, and managing slippage on every leg.
- **Custody Risk:** Hosted bots require handing over keys or signing permissions to a third-party server.

**Lexeme solves all four locally.** It runs a lightweight execution daemon on your own machine, reads live Subtensor pool reserves over pooled Substrate WebSockets, slices orders under a hard slippage cap, and signs extrinsics directly from your local SR25519 coldkey in `~/.bittensor/wallets/`.

---

## Key Features

### 1. Live Pool Explorer (`Finney` & `Testnet`)
- Lists every subnet open for staking, with the name and logo its owner set on-chain. New and renamed subnets appear by themselves. Subnets not open for staking are listed as locked.
- Queries live `SubtensorModule::SubnetTAO` and `SubtensorModule::SubnetAlphaIn` storage directly via pure-Python Substrate `Twox128` + `Blake2b128Concat` RPC calls over persistent pooled WebSockets.
- Displays live Alpha spot price, TAO liquidity depth, Net APY from the dividends validators were paid in the latest epoch (after their take), 24h price change, and real-time **Instant vs. TWAP** price impact and TAO saved for any trade size.

![Lexeme Pool Explorer](docs/images/pools.png)

### 2. Slippage-Capped TWAP Router
- Computes the exact constant-product AMM slice schedule needed to keep every fill under your configured `maxSlippagePct` cap (for example, `0.5%`).
- Spaces fills across blocks (`intervalBlocks`) so pool liquidity can recover between slices. The first slice is sent immediately.
- **On-Chain Price Limit:** Every live slice uses `add_stake_limit`, `remove_stake_limit`, or `move_stake_limit`, so the chain itself rejects a fill past your cap. A rejected slice is retried twice, then the job pauses.
- **Auto-Pause Guardrail:** Re-quotes live pool depth before every slice and automatically pauses the job if real-time slippage would breach your cap.
- **Validator Selection:** Stakes with the validator that pays best after its take, among those holding at least 1% of the subnet's stake, using the latest on-chain payout. You can choose another, and an order never splits between two.
- **Dry-Run Preview:** Simulates the full slice schedule against live reserves before any transaction is signed.

![Lexeme TWAP Router](docs/images/twap.png)

### 3. Non-Custodial Limit, Take-Profit & Stop-Loss Watchers
- Monitors live subnet Alpha spot prices each cycle and triggers automatically when your target price is crossed.
- Supports both **TWAP** (sliced under your slippage cap, showing TAO saved) and **Instant** (single-block fill, showing exact impact) execution modes.
- Enforces live staked-balance and dust guards on Take-Profit and Stop-Loss orders.

### 4. Multi-Subnet Basket Rebalancer
- Reads your live staked positions from the chain, wherever they were staked from, and calculates exact overweight and underweight drift against your target weights.
- Supports presets (`Equal Weight`, `Top 3 Liquidity`, `Match Current`) and custom sliders summing to `100%`.
- Generates sequenced, slippage-capped `move_stake_limit` rebalance legs with full cost and savings estimates.

![Lexeme Basket Rebalancer](docs/images/rebalancer.png)

### 5. Portfolio & Live Positions
- Aggregates your total TAO value, staked vs. free balance, cumulative slippage saved, and live per-subnet positions read directly from Subtensor.
- Displays Alpha held, spot price, 24h change, Net APY, and portfolio share for each staked subnet, with one-click **Take profit**, **Unstake**, **Rebalance**, and **Stake more** actions.

![Lexeme Portfolio](docs/images/portfolio.png)

### 6. Jobs & Execution Logs
- Tracks active, paused, completed, aborted, and dry-run jobs scoped strictly by `(wallet, network)` in local SQLite.
- Provides live **Pause / Resume / Abort** controls, per-slice fill logs, human-readable Subtensor error diagnostics (`SubtokenDisabled`, `AmountTooLow`, `InsufficientLiquidity`), and direct **Polkadot.js Explorer** and **Taostats** block links for on-chain coldkey fills.

![Lexeme Jobs & Execution Logs](docs/images/jobs.png)

### 7. Dual Wallet Modes (Testnet Sandbox + Real On-Chain Execution)
- **Testnet Sandbox:** Starts with `500 TAO` (with one-click `+100 TAO` top-up) against live Bittensor Testnet block heights and pool reserves, so you can test every workflow immediately with zero setup.
- **Local Coldkey (`~/.bittensor/wallets/`):** Generates or imports real SR25519 Bittensor coldkeys and signs/broadcasts real `SubtensorModule` stake, unstake, and move extrinsics on Bittensor Testnet (with live balance and stake reads and automatic `AlphaBalance` unit conversion).

---

## Architecture

![Lexeme architecture: the terminal, CLI, SDK, daemon and coldkey run on your machine, and signed slices go to Bittensor](docs/images/architecture.svg)

Everything except Bittensor runs on your machine. The web terminal, CLI, and SDK all place orders in one local job store. The execution daemon works through them slice by slice and signs each one locally, so your key is never sent anywhere.

---

## Quick Start

### Prerequisites
- **Node.js 18+** & `npm`
- **Python 3.10 to 3.12** *(Python 3.12 is recommended on Windows for prebuilt `py-sr25519-bindings` wheels)*

### 1. Clone the repository
```bash
git clone https://github.com/paulusesthis/lexeme.git
cd lexeme
```

### 2. Set up & start the Backend (`FastAPI` + Execution Daemon)

**macOS / Linux:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e . substrate-interface
lexeme serve
```

**Windows (Git Bash):**
```bash
cd backend
py -3.12 -m venv .venv312
./.venv312/Scripts/pip.exe install -e . substrate-interface
./.venv312/Scripts/lexeme.exe serve
```

The backend API and background execution daemon start at `http://127.0.0.1:8000`.

### 3. Set up & start the Frontend Terminal
In a second terminal from the repository root:
```bash
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Testing Real On-Chain Bittensor Testnet Execution

You can test the full UI immediately in **Testnet Sandbox** mode, or execute **real signed extrinsics on Bittensor Testnet**:

1. Create a local non-custodial SR25519 coldkey (stored only on your machine in `~/.bittensor/wallets/main/`):
   ```bash
   lexeme wallet create --name main
   ```
   You will be asked for a passphrase, which encrypts the key on disk. Write down the mnemonic: it is the only way to recover the wallet if you lose the passphrase.
2. Open the **Wallet** selector in the Lexeme top bar and select **`main`**, then enter its passphrase to unlock it. The key stays in memory until the backend stops.
3. Click the **Faucet** button in the top bar (or visit [taoswap.org/testnet-faucet](https://taoswap.org/testnet-faucet)) to fund your Testnet address with free Testnet TAO.
4. Submit a **TWAP Stake** or **TWAP Unstake** on an active Testnet subnet (e.g., `SN1 Apex`) and inspect the confirmed slices and real block/extrinsic hashes in **Jobs & Logs** (linked directly to Polkadot.js Explorer).

---

## CLI & Python SDK Usage

The Web Terminal, CLI (`lexeme`), and Python SDK (`from lexeme import Router`) all share the same local SQLite database and local coldkeys in `~/.bittensor/wallets/`. Any `--live` job or watcher created from the CLI or SDK is automatically picked up by the background daemon (`lexeme serve`) and appears live in the browser UI.

### 1. Install the CLI & Python SDK

From the repository root (`lexeme/`):

**macOS / Linux:**
```bash
python3 -m venv backend/.venv
source backend/.venv/bin/activate
pip install -e ./backend substrate-interface

# Verify the installation
lexeme --help
```

**Windows (Git Bash):**
```bash
py -3.12 -m venv backend/.venv312
source backend/.venv312/Scripts/activate
pip install -e ./backend substrate-interface

# Verify the installation
lexeme --help
```

**Windows (PowerShell):**
```powershell
py -3.12 -m venv backend\.venv312
.\backend\.venv312\Scripts\Activate.ps1
pip install -e .\backend substrate-interface

# Verify the installation
lexeme --help
```

Once your virtual environment is activated, both the `lexeme` CLI command and `from lexeme import Router` are available directly in your shell.

### 2. Start the Execution Daemon (Required for `--live` Orders)
In one terminal (with the venv activated), start the local daemon so live TWAP slices, limit watchers, and rebalances execute automatically:
```bash
lexeme serve
```
*(Read-only commands like `lexeme pools`, `lexeme quote`, and `--dry-run` work even without `lexeme serve` running.)*

### 3. Wallet Setup & Selection (CLI)
```bash
# Create a new local SR25519 coldkey (or pass --mnemonic "..." to import one)
lexeme wallet create --name main

# Encrypt a key made by an older version of Lexeme, which stored it as plain text
lexeme wallet encrypt --name main

# List discovered local coldkeys and show which wallet is currently active
lexeme wallet list

# Switch active execution wallet to your local coldkey or back to sandbox
lexeme wallet use main
lexeme wallet use sandbox
```

### 4. Pools, Quotes & Execution (CLI)
```bash
# Inspect live Finney or Testnet pools and TWAP savings
lexeme pools --network testnet --size 50

# Compare instant vs. slippage-capped TWAP quote for a subnet
lexeme quote --netuid 1 --amount 50 --max-slippage 0.5 --network testnet

# Run a slippage-capped TWAP stake or unstake (--dry-run or --live)
lexeme twap stake --netuid 1 --amount 10 --max-slippage 0.5 --interval 10 --network testnet --live
lexeme twap unstake --netuid 1 --amount 5 --max-slippage 0.5 --network testnet --live

# See who pays best on a subnet, and stake with someone in particular
lexeme validators --netuid 64 --network finney
lexeme twap stake --netuid 19 --amount 10 --validator <hotkey> --network testnet --live

# Register a local Limit Stake, Take-Profit, or Stop-Loss price watcher
lexeme limit --kind limit-stake --netuid 1 --target 0.00025 --amount 5 --max-slippage 0.5 --network testnet
lexeme limit --kind take-profit --netuid 1 --target 0.00040 --amount 5 --max-slippage 0.5 --network testnet

# Plan and execute a multi-subnet basket rebalance (weights must sum to 100)
lexeme rebalance --targets "1:50,64:50" --max-slippage 0.5 --network testnet --dry-run

# Inspect all recent jobs and slice progress
lexeme jobs
```

### 5. Python SDK
With the same virtual environment activated (from Step 1), save a script (for example, `trade.py`) and run `python trade.py`:

```python
from lexeme import Router

# Select a local coldkey ("main"), "sandbox", or omit wallet= to use the currently active wallet
router = Router(wallet="main", network="testnet", dry_run=True)

# 1. Fetch live pools and quote a trade
pools = router.pools()
quote = router.quote(netuid=1, amount=50.0, max_slippage=0.5)
print(f"Instant: -{quote.instantPct:.2f}% | TWAP ({quote.slices}x): -{quote.twapPct:.2f}% | Saved: +{quote.savedTao:.2f} TAO")

# 2. Submit a slippage-capped TWAP order (set dry_run=False for live execution)
job = router.twap(netuid=1, amount=10.0, direction="stake", max_slippage=0.5, interval_blocks=10)
print(job.label, job.status, f"{job.totalSlices} slices")

# See who pays best on a subnet. Pass validator=<hotkey> to twap() to choose one yourself
for v in router.validators(netuid=19)[:3]:
    print(v.name or v.hotkey, v.netApy, "recommended" if v.recommended else "")

# 3. Register a non-custodial price watcher ("limit-stake", "take-profit", or "stop-loss")
watcher = router.limit(netuid=1, kind="limit-stake", target_price=0.00025, amount=5.0, max_slippage=0.5)

# 4. Plan or execute a multi-subnet basket rebalance
plan = router.plan_rebalance(targets={1: 50, 64: 50}, max_slippage=0.5)
rebalance_job = router.rebalance(targets={1: 50, 64: 50}, max_slippage=0.5)
```

---

## Security & Non-Custodial Guardrails

- **Local Custody Only:** Private keys and mnemonics are generated and stored strictly on your local filesystem (`~/.bittensor/wallets/`) and are never transmitted to any external server or committed to git.
- **Encrypted Keys:** Coldkeys are encrypted with your passphrase (Argon2id + XSalsa20-Poly1305) and are only decrypted in memory. After a restart, live jobs pause at their next slice until you unlock the wallet and resume them.
- **Mainnet Safety Lock:** Live Finney orders are refused by the API, CLI, SDK, and signer unless the backend runs with `LEXEME_ALLOW_MAINNET=1` and the key is encrypted. The web terminal is always dry-run on mainnet.
- **Protected Local API:** The API only accepts requests from the local web terminal, and requires a token stored in `backend/data/api-token`. The Vite dev server adds it for you.
- **Per-Slice Slippage Protection:** Every live slice re-checks pool depth before signing, auto-pauses if market impact exceeds your cap, and carries an on-chain price limit.
- **No Trading on Stale Data:** If the chain cannot be reached, jobs and watchers wait. The sample prices shown in that state are labelled and never traded on.

### Backend Settings

| Variable | Purpose |
| --- | --- |
| `LEXEME_ALLOW_MAINNET=1` | Allow live mainnet orders from the CLI, SDK, and API. |
| `LEXEME_WALLET_PASSPHRASE` | Unlock the active wallet when `lexeme serve` starts, instead of prompting. |
| `LEXEME_API_TOKEN` | Use this API token instead of the generated one. |
| `LEXEME_ALLOWED_ORIGINS`, `LEXEME_ALLOWED_HOSTS` | Extra comma-separated origins and hostnames the API accepts. |
| `LEXEME_PUBLIC_DEMO=1` | Run a hosted, sandbox-only API with no token, local wallets, or signing. Each browser gets its own sandbox. |

---

## Tests

```bash
pip install -e "./backend[dev]"
python -m pytest backend
npm run typecheck
```

---

## Repository Structure

```text
lexeme/
├── docs/images/                # Terminal screenshots embedded in README
├── src/                        # React + TypeScript + Tailwind v4 frontend
│   ├── components/             # Shared layout (AppShell, AppTopBar, WalletModal) & UI primitives
│   ├── context/                # TaoRouteContext (live polling, wallet & network state)
│   ├── lib/                    # API client, AMM math helpers, formatting
│   └── pages/
│       ├── landing/            # Product-first landing page with WebGL Eclipse & live showcase
│       ├── pool-explorer/      # Live subnet liquidity & slippage table
│       ├── twap-router/        # Slippage-capped TWAP order builder & schedule
│       ├── limit-orders/       # Limit Stake, Take-Profit & Stop-Loss watchers
│       ├── rebalancer/         # Multi-subnet drift chart & rebalance planner
│       └── jobs-logs/          # Live job queue, controls & per-slice execution logs
└── backend/                    # Python FastAPI + Async Daemon + CLI + SDK
    ├── pyproject.toml
    └── lexeme/                 # `from lexeme import Router` SDK entrypoint
    └── taoroute/
        ├── api.py              # REST API endpoints
        ├── cli.py              # Typer/Rich CLI (`lexeme`)
        ├── sdk.py              # Programmatic Python `Router` SDK
        ├── engine.py           # Async TWAP, watcher & rebalance execution daemon
        ├── subtensor_client.py # Pooled Substrate WS RPC & local SR25519 signing
        ├── amm.py              # Constant-product dTAO AMM slippage & rebalance math
        ├── storage.py          # SQLite persistence scoped by (wallet, network)
        └── models.py           # Pydantic schemas
```

---

## Roadmap

- **Mainnet Execution in the Web Terminal:** Explicit confirmation flow plus hardware wallet support.
- **Validator History:** Weigh validators by their payouts over many epochs and by uptime, not only the latest payout.
- **Cross-Subnet Atomic Pathfinding:** Multi-hop routing and emission-weighted auto-rebalancing schedules.
- **Webhook & Telegram Alerts:** Push notifications on watcher triggers, auto-pauses, and completed TWAP jobs.

---

## License

MIT
