# Lexeme

**Stake, unstake and rebalance on Bittensor subnets, and know the cost before you send anything.** Lexeme splits a large trade into slices that each stay under a slippage cap you set, watches prices for you, and signs on your own machine with your own coldkey.

**[Live demo](https://uselexeme.vercel.app)** (nothing to install) | **[Demo video](https://www.youtube.com/watch?v=LNZxBYias_c)**

![The TWAP Router showing what a stake costs, its slices and how it moves the pool price](docs/images/twap.png)

## The problem

Every Bittensor subnet has its own pool of TAO and Alpha. A large stake or unstake moves that pool's price against you, and most pools are small. On 27 December 2026, staking 500 TAO on mainnet would have lost 12.6 TAO to slippage and the swap fee in SN1, and more than 25 TAO in 99 of the 139 open subnets.

Tools for this exist, but in separate places. The chain itself has limit, take-profit and stop-loss orders, which wallets such as [TAO.com](https://www.tao.com) offer. Lexeme puts price targets, slicing, rebalancing and validator choice in one open-source tool that you run yourself and can script. You do not give a service your key or permission to trade for you.

## What it does

| | |
| --- | --- |
| **Pool Explorer** | Price, liquidity, net APY and the real cost of a trade for every subnet, read live from the chain. |
| **TWAP Router** | Shows what the whole order costs, then sends it in slices under your slippage cap. It pauses if a slice would pass the cap. An optional price limit holds slices back while the price is too far from where it started. |
| **Limit Orders** | Watches the price, then stakes, takes profit or stops a loss when it reaches your target. |
| **Rebalancer** | Works out and sends the trades that bring your subnets to the weights you choose. |
| **Validator choice** | Recommends the validator that pays stakers best after its take, and lets you choose another. **Change validator** in Portfolio moves stake you already have, without unstaking it. |
| **Portfolio and Jobs** | Your positions and what they earn, and every slice sent, with pause, resume and abort. |

You can use it from the web terminal, the [command line](#command-line), [Python](#python-sdk) or a [REST API](#rest-api). They share the same wallet and jobs, so an order placed in one appears in the others.

| Pool Explorer | Rebalancer |
| --- | --- |
| ![Pool Explorer](docs/images/pools.png) | ![Rebalancer](docs/images/rebalancer.png) |
| **Portfolio** | **Jobs** |
| ![Portfolio](docs/images/portfolio.png) | ![Jobs](docs/images/jobs.png) |

## Run it on your machine

You need **Python 3.11 to 3.13** and **Node.js 20.19+ or 22.12+**.

```bash
git clone https://github.com/paulusesthis/lexeme.git
cd lexeme
npm start
```

The first start installs everything, which takes a few minutes. When it says Lexeme is ready, open http://localhost:5173. Orders only run while that window is open. Press Ctrl+C to stop.

You start in a **sandbox** with 500 TAO to trade. Prices are live, fills are simulated, and no wallet is needed.

<details>
<summary>Install and start each part yourself</summary>

Backend, which serves the API and sends your orders:

```bash
python3 -m venv backend/.venv            # Windows: py -3.12 -m venv backend/.venv
source backend/.venv/bin/activate        # Windows: see Command line below
pip install -e ./backend
lexeme serve
```

Web terminal, in a second window:

```bash
npm install
npm run dev
```

</details>

## Make a real trade on testnet

1. Open a second window and turn on the [`lexeme` command](#command-line). Create a coldkey, choose a passphrase and write down the mnemonic it prints.
   ```bash
   lexeme wallet create --name main
   ```
2. In the web terminal, switch to **Testnet**, open the wallet menu at the top right, choose **main** and enter your passphrase.
3. Click **Faucet** to get free testnet TAO.
4. In **TWAP Router**, choose a subnet where the Validator box shows an APY, such as SN27. Enter a small amount and click **Start TWAP**.
5. Open the order in **Jobs**. Each slice links to its block on a public explorer.

**Already have a `btcli` wallet?** Lexeme lists it and shows its balances, but cannot sign with its key file. To trade with it, import its mnemonic under a new name with `lexeme wallet create --name <new name> --mnemonic "<words>"`.

## Command line

Turn on the `lexeme` command in each new window, from the `lexeme` folder:

```bash
source backend/.venv/bin/activate        # macOS and Linux
source backend/.venv/Scripts/activate    # Windows, Git Bash
backend/.venv/Scripts/Activate.ps1       # Windows, PowerShell
```

Trades are dry runs unless you add `--live`. Live orders are sent by the backend, so Lexeme must be running. They use the active wallet, which is the sandbox until you change it.

```bash
# Look around
lexeme pools --network finney --size 500
lexeme quote --network finney --netuid 1 --amount 500
lexeme validators --network finney --netuid 64

# Choose who you trade as
lexeme wallet list
lexeme wallet use main        # or: sandbox

# Trade
lexeme twap stake --netuid 27 --amount 10 --max-slippage 0.5 --live
lexeme twap unstake --netuid 27 --amount 5 --live
lexeme twap stake --netuid 27 --amount 50 --price-limit 3 --expires 24 --live    # Wait while the price is over 3% up
lexeme limit --kind take-profit --netuid 27 --target 0.0004 --amount 5 --live
lexeme rebalance --targets "27:60,64:40" --live    # Splits what you already have staked
lexeme change-validator --netuid 27 --live    # To the recommended validator, without unstaking
lexeme jobs
```

`--kind` is `limit-stake`, `take-profit` or `stop-loss`. Trades default to testnet. Run any command with `--help` to see every option.

## Python SDK

```python
from lexeme import Router

router = Router(network="testnet", dry_run=True)  # dry_run=False places live orders

quote = router.quote(netuid=27, amount=50, max_slippage=0.5)
print(f"Costs {quote.costTao:.2f} TAO ({quote.costPct:.2f}%), sent in {quote.slices} slices")

best = router.validators(netuid=27)[0]  # The recommended one comes first
job = router.twap(netuid=27, amount=10, direction="stake", validator=best.hotkey)
print(job.label, job.status, job.totalSlices)

router.twap(netuid=27, amount=50, price_limit=3, expire_hours=24)  # Wait while the price is over 3% up

router.change_validator(netuid=27)  # Move your stake to the recommended one, without unstaking

router.limit(netuid=27, kind="stop-loss", target_price=0.0001, amount=5)

plan = router.plan_rebalance(targets={27: 60, 64: 40})  # router.rebalance() carries it out
print(plan.totalMoveTao, "TAO to move")
```

`Router(wallet="main")` switches the active wallet, for the web terminal too. Orders that cannot be placed raise a `LexemeError` that says why.

## REST API

The backend listens on `http://127.0.0.1:8000`. Send the token it created on first start:

```bash
curl -H "Authorization: Bearer $(cat backend/data/api-token)" \
  "http://127.0.0.1:8000/api/quote?network=finney&netuid=1&amountTao=500"
```

Every route and its fields are described at `/openapi.json`, using the same token.

## How it works

![Orders from the web terminal, CLI and SDK go to a local job store. A daemon checks, signs and sends each slice to Bittensor](docs/images/architecture.svg)

**Sizing.** Subnet pools follow `TAO × Alpha = k`, so the cost of a trade can be worked out from the pool's reserves and the chain's swap fee of about 0.05%. On 27 December 2026 this matched the chain's own simulation to within 0.01 percentage points on ten pools. Lexeme uses the fewest slices that keep each one under your cap.

**What slicing does.** It limits what any single transaction can lose, and lets you pause or stop partway. It does not make the order cheaper by itself. We recorded 1,100 mainnet blocks (3.7 hours) on 26 December 2026 and followed 267 trades that moved a pool's price by 0.3% or more. Two minutes later, the price had come at least 90% of the way back after only 6% of them. So Lexeme quotes the cost of the whole order as if the price never recovers.

**Price limit.** You can set how far the price may move from where it started, and for how long to keep trying. A slice that would push the price past the limit waits until other trades bring it back. When the time runs out, the rest is kept, or sent anyway if you choose that. If you keep the rest, the limit caps what you pay. It does not get you a better price, and most large orders will not fill completely. We replayed orders that cost 3% on their own over six hours of that day's mainnet prices, with a 3% limit. After three hours they were 48% filled on average, and 3% of them had finished.

**Sending.** Before every slice, the daemon reads the pool again and pauses the order if the slice would pass your cap. It then signs `add_stake_limit`, `remove_stake_limit` or `move_stake_limit` with a price limit, so the chain itself rejects a bad fill. A rejected slice is retried twice, then the order pauses.

**Choosing a validator.** Lexeme compares what stakers really earned over the last 7 days, after each validator's take, among those holding at least 1% of the subnet's stake. The chain keeps each validator's total stake and total shares. Staking and unstaking leave the stake per share alone, and only payouts raise it, so its growth over a week is the exact return. Lexeme reads it once per day of that week, which also shows how many of those days a validator paid. If the history cannot be read, it uses the latest payout and says so. An order stays with one validator from start to finish.

**Changing validator.** This uses the chain's `move_stake` call with the same subnet on both sides. No pool is involved, so there is no slippage or swap fee, only a network fee of about 0.0004 TAO. It moves everything you hold with one validator, and is refused while another order is trading on that subnet.

**When something fails.** If the chain cannot be reached, orders and watchers wait and never trade on old prices. If Lexeme stops while a slice is being sent, that order pauses and asks you to check your stake first, so nothing is traded twice.

## Security

- **Your key stays with you.** It is encrypted with your passphrase (Argon2id and XSalsa20-Poly1305) in `~/.bittensor/wallets/` and only decrypted in memory. After a restart, live orders wait for you to unlock the wallet.
- **Mainnet is locked by default.** Live mainnet orders need `LEXEME_ALLOW_MAINNET=1` and an encrypted key, and can only be placed from the CLI, SDK or API. The web terminal is always a dry run on mainnet.
- **The local API is protected.** It checks the token, host and origin of each request, so other websites cannot place orders through it.
- **The live demo cannot sign.** It has no wallets, and each visitor gets a separate sandbox.

## Settings

Set these as environment variables before starting Lexeme. All are optional.

| Variable | What it does |
| --- | --- |
| `LEXEME_ALLOW_MAINNET=1` | Allows live mainnet orders. |
| `LEXEME_WALLET_PASSPHRASE` | Unlocks the active wallet at start instead of asking. |
| `LEXEME_API_TOKEN` | Replaces the generated API token. |
| `LEXEME_ALLOWED_ORIGINS`, `LEXEME_ALLOWED_HOSTS` | Extra addresses the API accepts, separated by commas. |
| `LEXEME_PUBLIC_DEMO=1` | Runs a public, sandbox-only API, as the live demo does. |
| `TAOROUTE_FINNEY_WS`, `TAOROUTE_TESTNET_WS` | Use your own Subtensor node. |
| `TAOROUTE_DATA_DIR` | Where orders and the API token are kept. Defaults to `backend/data`. |

To host the web terminal separately from the API, build it with `VITE_API_URL` set to the API's address.

## Limits and what is next

- **Costs are estimates.** Other people's trades can make an order cost more or less while it runs, and each slice pays its own network fee of about 0.001 TAO. The costs shown include slippage and the chain's swap fee, but not that network fee. The cap applies to each slice, not to the whole order. A price limit covers the whole order, unless you choose to send the rest anyway.
- **Your machine has to stay on.** Orders and watchers only run while Lexeme does. Unlike the chain's own limit orders, a stop-loss here cannot fire while your machine is off.
- **APY looks back, not ahead.** It is the last 7 days as a yearly rate, in Alpha. It does not include changes in the Alpha price, and the next week can differ.
- **No alerts yet.** Next: webhook and Telegram messages when an order fills, pauses or triggers.
- **No mainnet trading in the web terminal yet.** Real trades have only been made on testnet so far. Next: a clear confirmation step and hardware wallet support.

## Development

```bash
pip install -e "./backend[dev]"
python -m pytest backend
npm run typecheck
```

| Path | Contents |
| --- | --- |
| `backend/taoroute/engine.py` | Orders, watchers and the daemon that sends slices |
| `backend/taoroute/amm.py` | Slippage, slicing and rebalance maths |
| `backend/taoroute/subtensor_client.py` | Chain reads, validator ranking and signing |
| `backend/taoroute/keystore.py` | Key encryption |
| `backend/taoroute/api.py`, `cli.py`, `sdk.py` | REST API, command line and Python SDK |
| `backend/tests/` | Backend tests |
| `src/pages/`, `src/components/` | Web terminal (React, TypeScript, Tailwind) |

## License

[MIT](LICENSE)
