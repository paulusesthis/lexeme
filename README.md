<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
    <img src="docs/images/logo-light.svg" alt="Lexeme" width="260">
  </picture>
</p>

<h3 align="center">A better way to stake TAO.</h3>

<p align="center">
  <a href="https://uselexeme.vercel.app"><b>Live demo</b></a> ·
  <a href="https://www.youtube.com/watch?v=8Z8XBwhbezM"><b>Demo video</b></a>
</p>

<p align="center">
  <a href="https://github.com/paulusesthis/lexeme/actions/workflows/ci.yml"><img src="https://github.com/paulusesthis/lexeme/actions/workflows/ci.yml/badge.svg" alt="Tests"></a>
</p>

<p align="center">
  <a href="https://uselexeme.vercel.app"><img src="docs/images/banner.png" alt="The TWAP Router showing what a 500 TAO stake costs and its six slices, in front of a TAO coin cut into slices"></a>
</p>

**Stake, unstake and rebalance on Bittensor subnets, and know the cost before you send anything.** Lexeme splits a large trade into slices that each stay under a slippage cap you set, watches prices for you, and signs on your own machine with your own coldkey.

<p align="center">
  <a href="#why-slice-an-order">Why slice</a> ·
  <a href="#run-it-on-your-machine">Run it</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#what-has-been-tested">What has been tested</a> ·
  <a href="#ai-assistants">AI assistants</a> ·
  <a href="#command-line">Command line</a> ·
  <a href="#python-sdk">Python SDK</a> ·
  <a href="#rest-api">REST API</a> ·
  <a href="#security">Security</a> ·
  <a href="#limits-and-what-is-next">Limits</a>
</p>

## The problem

Since the Dynamic TAO (dTAO) upgrade in February 2025, every Bittensor subnet has its own token, called Alpha, and its own pool of TAO and Alpha. Staking on a subnet now means buying its Alpha, and unstaking means selling it. A large stake or unstake moves that pool's price against you, and most pools are small. On 27 December 2026, staking 500 TAO on mainnet would have lost 12.6 TAO to slippage and the swap fee in SN1, and more than 25 TAO in 99 of the 139 open subnets.

Tools for this exist, but in separate places. The chain itself can carry out signed limit, take-profit and stop-loss orders, which wallets such as [TAO.com](https://www.tao.com) offer. Lexeme puts price targets, slicing, rebalancing and validator choice in one open-source tool that you run yourself and can script. You do not give a service your key or permission to trade for you.

## What it does

| Part | What it does |
| --- | --- |
| **Pool Explorer** | Price, liquidity, net APY and the real cost of a trade for every subnet, read live from the chain. |
| **TWAP Router** | Shows what the whole order costs, then sends it in slices under your slippage cap. It pauses if a slice would pass the cap. An optional price limit holds slices back while the price is too far from where it started. |
| **Limit Orders** | Watches the price, then stakes, takes profit or stops a loss when it reaches your target. |
| **Rebalancer** | Works out and sends the trades that bring your subnets to the weights you choose. |
| **Validator choice** | Recommends the validator that pays stakers best after its take, and lets you choose another. **Change validator** in Portfolio moves stake you already have, without unstaking it. |
| **Portfolio and Jobs** | Your positions and what they earn, and every slice sent, with pause, resume and abort. |

You can use it from the web terminal, an [AI assistant](#ai-assistants), the [command line](#command-line), [Python](#python-sdk) or a [REST API](#rest-api). They share the same wallet and jobs, so an order placed in one appears in the others.

| Pool Explorer | Rebalancer |
| --- | --- |
| ![Pool Explorer](docs/images/pools.png) | ![Rebalancer](docs/images/rebalancer.png) |
| **Portfolio** | **Jobs** |
| ![Portfolio](docs/images/portfolio.png) | ![Jobs](docs/images/jobs.png) |

## Why slice an order?

**Slicing gives you control, not a discount.** Sending 10 TAO in two slices costs about the same as sending it at once, because [prices rarely come back quickly](#do-prices-recover-between-slices) between slices. So Lexeme always quotes the cost of the whole order, as if the price never recovers.

| You get | What it means |
| --- | --- |
| **A cap on every slice** | No single transaction can lose more to slippage than you allow. The chain enforces it too. |
| **Time to change your mind** | Pause or abort partway, and the slices still waiting are never sent. One already on its way to the chain can still go through. An order sent all at once cannot be stopped. |
| **A pause when the pool changes** | The pool is read again before each slice. If the slice would now pass your cap, the order pauses. |
| **A limit on the price** | With a [price limit](#price-limit), slices wait while the price is too far from where it started. The order may not finish. |

The cap and the pause depend on **Pause if slippage rises**, which is on unless you turn it off. Slicing matters most when an order is large for its pool. A small one fits in a single slice, and Lexeme sends it that way.

## Run it on your machine

You need **Python 3.11 to 3.13** and **Node.js 20.19+ or 22.12+**.

```bash
git clone https://github.com/paulusesthis/lexeme.git
cd lexeme
npm start
```

The first start installs everything, which takes a few minutes. When it says Lexeme is ready, open http://localhost:5173. Orders only run while that window is open. Press Ctrl+C to stop.

You start in a **sandbox** with 500 TAO to trade. Prices are live, fills are simulated, and no wallet is needed. It works on mainnet and testnet, with a separate balance on each.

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
4. In **TWAP Router**, choose a subnet where the Validator box shows an APY, such as SN27. Enter a small amount and click **Stake**, then check the order and confirm it.
5. Open the order in **Jobs**. Each slice links to its block on a public explorer.

**Already have a `btcli` wallet?** Lexeme lists it and shows its balances, but cannot sign with its key file. To trade with it, import its mnemonic under a new name with `lexeme wallet create --name <new name> --mnemonic "<words>"`.

## How it works

![Orders from the web terminal, CLI and SDK go to a local job store. A daemon checks, signs and sends each slice to Bittensor](docs/images/architecture.svg)

### Where the data comes from

![Lexeme reads the Bittensor chain through public mainnet, archive and testnet nodes, then works out prices, costs and returns on your machine](docs/images/data-sources.svg)

Lexeme reads pools, stake and validators straight from the Bittensor chain, through the public nodes run by the OpenTensor Foundation. There is no API key, account or third-party data service behind the numbers: it works out prices, costs and APY itself from the raw chain data.

Anything from the past, such as the 24-hour change and a week of validator returns, comes from an archive node, because the normal mainnet node does not keep old data. The public nodes are shared, so Lexeme asks for many values at once and keeps slower figures for 10 to 30 minutes. You can use [your own nodes](#settings) instead.

### Working out the cost

Subnet pools follow `TAO × Alpha = k`, so the cost of a trade can be worked out from the pool's reserves and the chain's swap fee of about 0.05%. Lexeme uses the fewest slices that keep each one under your cap.

### Price limit

You can set how far the price may move from where it started, and for how long to keep trying. A slice that would push the price past the limit waits until other trades bring it back. When the time runs out, the rest is kept, or sent anyway if you choose that.

If you keep the rest, the limit caps what you pay. It does not get you a better price, and most large orders will not fill completely.

### Sending a slice

Before every slice, the daemon reads the pool again and pauses the order if the slice would pass your cap. It then signs `add_stake_limit`, `remove_stake_limit` or `move_stake_limit` with a price limit, so the chain itself rejects a bad fill. A rejected slice is retried twice, then the order pauses.

### Choosing a validator

Lexeme compares what stakers really earned over the last 7 days, after each validator's take, among those holding at least 1% of the subnet's stake. An order stays with one validator from start to finish.

The chain keeps each validator's total stake and total shares. Staking and unstaking leave the stake per share alone, and only payouts raise it, so its growth over a week is the exact return. Lexeme reads it once per day of that week, which also shows how many of those days a validator paid. If the history cannot be read, it uses the latest payout and says so.

### Changing validator

This uses the chain's `move_stake` call with the same subnet on both sides. No pool is involved, so there is no slippage or swap fee, only a network fee of about 0.0004 TAO. It moves everything you hold with one validator, and is refused while another order is trading on that subnet.

### When something fails

If the chain cannot be reached, orders and watchers wait and never trade on old prices. If Lexeme stops while a slice is being sent, that order pauses and asks you to check your stake first, so nothing is traded twice.

## What has been tested

The trades and measurements below were made on 26 and 27 December 2026. Real trades were made on **testnet only**. Mainnet was only read.

### Real orders on testnet

15 orders of 0.17 to 0.81 TAO, 22 transactions, all signed and sent by Lexeme:

| Tested | What happened |
| --- | --- |
| **Stake and unstake in slices** | Every slice that was sent was filled, each in its own transaction. |
| **Price limit, keep the rest** | Slices stopped at the limit, for a stake and for an unstake. When the time ran out, the rest was not traded. |
| **Price limit, send the rest** | The remaining slices were sent when the time ran out. |
| **Abort while waiting** | The order stopped and nothing more was sent. |
| **Stop-loss, take-profit and limit stake** | Each one traded once its target was met. Targets were set close to the market price so they would trigger. A stop-loss and a limit stake with targets 10% away kept waiting. |
| **Rebalance** | Moved stake from one subnet to another, then back. |
| **Change validator** | Moved all the stake on a subnet to another validator, then back. |
| **Orders from an assistant** | A program using the same protocol as AI apps placed a stake and an unstake. A third order, over its limit, was refused. |

We also sent the chain a trade that had to break its own price limit, without Lexeme's check in the way. The chain refused it and nothing was traded.

### Checked against the chain

| Figure | Compared with | Result |
| --- | --- | --- |
| **Cost of a trade** | The chain's own swap simulation, on 10 mainnet pools | Within 0.01 percentage points |
| **Validator returns** | The dividends the chain recorded for one payout, for 36 validators in 6 subnets on mainnet and testnet | Match to about 4 digits |

### Do prices recover between slices?

We recorded 3,117 mainnet blocks (10 hours, in two parts) and followed the 639 trades that moved a pool's price by 0.3% or more, across 65 subnets.

| Time after the trade | Trades where the price had come at least 90% of the way back |
| --- | --- |
| 1 minute | 5% |
| 2 minutes | 9% |
| 1 hour | 27% |

This is why Lexeme makes no claim that slicing saves money. It was a quiet holiday period and only one trade moved a price by more than 5%, so it says little about very large trades.

We also replayed orders that cost 3% on their own over the same 10 hours, with a 3% price limit. After three hours they were 48% filled on average, and 3% of them had finished.

### Automated tests

200 backend tests run against a simulated chain, so they need no wallet or network. GitHub runs them on every push, along with the type check and build of the web terminal. They cover:

- **Orders:** slicing, slippage caps, price limits, rebalancing, and pause, resume and abort.
- **Failures:** a lost connection, a restart in the middle of a slice, and two orders on the same subnet.
- **Validators:** seven-day returns, missing history, validators that stop paying, and changing validator.
- **Safety:** key encryption, the mainnet lock, API tokens, what an AI assistant may do, and separate sandboxes for demo visitors.

[Development](#development) shows how to run them.

### Not tested yet

Live trades on mainnet, and very large orders.

## AI assistants

Claude, Grok Build (formerly Cursor) and other apps that support the [Model Context Protocol](https://modelcontextprotocol.io) can use Lexeme for you. Ask in plain words:

- *What would it cost to stake 200 TAO in SN64?*
- *Who should I stake with on SN1, and how steadily have they paid?*
- *Plan a rebalance to 60% SN27 and 40% SN64 on testnet.*

Turn on the [`lexeme` command](#command-line), then run this. It prints what to paste into your app:

```bash
lexeme mcp --setup
```

**It cannot trade unless you let it.** By default an assistant gets live prices, costs, validators, your balances and dry runs. To let it place orders, set the most TAO it may trade in 24 hours, buying and selling together:

```bash
lexeme mcp --setup --live-limit 5
```

It can then stake, unstake, set price targets and stop orders with your active wallet. The limit covers all chats together. It counts orders that were stopped too, and the assistant cannot raise it. Mainnet stays locked unless you also [allow it](#settings). As always, Lexeme must be running for orders to be sent.

The assistant never sees your key, passphrase or wallet address. It does see your balances and orders, and so does the company that runs it.

## Command line

Turn on the `lexeme` command in each new window, from the `lexeme` folder:

```bash
source backend/.venv/bin/activate        # macOS and Linux
source backend/.venv/Scripts/activate    # Windows, Git Bash
backend/.venv/Scripts/Activate.ps1       # Windows, PowerShell
```

Trades are dry runs unless you add `--live`. Live orders are sent by the backend, so Lexeme must be running. They use the active wallet, which is the sandbox until you change it. With your own wallet on testnet, a dry run also checks that its key opens and that it has enough TAO or stake.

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

## Security

- **Your key stays with you.** It is encrypted with your passphrase (Argon2id and XSalsa20-Poly1305) in `~/.bittensor/wallets/` and only decrypted in memory. After a restart, unlock the wallet once so Lexeme can sign again. Until you do, the web terminal warns you, and an order that comes due is paused instead of sent.
- **Mainnet is locked by default.** Live mainnet orders need `LEXEME_ALLOW_MAINNET=1` and an encrypted key, and the web terminal warns you that the TAO is real before each one. An unencrypted key can only do dry runs there. The sandbox trades play money, so it is never locked.
- **The local API is protected.** It checks the token, host and origin of each request, so other websites cannot place orders through it.
- **The live demo cannot sign.** It has no wallets, and each visitor gets a separate sandbox.

## Settings

Set these as environment variables before starting Lexeme. All are optional.

| Variable | What it does |
| --- | --- |
| `LEXEME_ALLOW_MAINNET=1` | Allows live mainnet orders, in the web terminal too. Off by default. |
| `LEXEME_WALLET_PASSPHRASE` | Unlocks the active wallet at start instead of asking. |
| `LEXEME_API_TOKEN` | Replaces the generated API token. |
| `LEXEME_ALLOWED_ORIGINS`, `LEXEME_ALLOWED_HOSTS` | Extra addresses the API accepts, separated by commas. |
| `LEXEME_PUBLIC_DEMO=1` | Runs a public, sandbox-only API, as the live demo does. |
| `TAOROUTE_FINNEY_WS`, `TAOROUTE_TESTNET_WS` | Use your own Subtensor node. |
| `TAOROUTE_FINNEY_ARCHIVE_WS`, `TAOROUTE_TESTNET_ARCHIVE_WS` | Use your own node for older data. On mainnet it must be an archive node. On testnet it defaults to the node above. |
| `TAOROUTE_DATA_DIR` | Where orders and the API token are kept. Defaults to `backend/data`. |

To host the web terminal separately from the API, build it with `VITE_API_URL` set to the API's address.

## Limits and what is next

- **Costs are estimates.** Other people's trades can make an order cost more or less while it runs. The costs shown include slippage and the chain's swap fee, but not the network fee of about 0.001 TAO per slice.
- **The cap applies to each slice**, not to the whole order. A price limit covers the whole order, unless you choose to send the rest anyway.
- **Your machine has to stay on.** Orders and watchers only run while Lexeme does, so a stop-loss cannot trigger while your machine is off.
- **APY looks back, not ahead.** It is the last 7 days as a yearly rate, in Alpha. It does not include changes in the Alpha price, and the next week can differ.
- **Mainnet orders have not been tested.** They are locked until you [allow them](#settings). Start with a small amount.
- **No hardware wallets yet.** Lexeme signs with a key file on your machine.

**A stop-loss that works while your machine is off** is possible, but not built. Bittensor can carry out an order you signed earlier, but it does not watch the price, so somebody has to submit the order at the right moment. We tried this on testnet with a second account that never had the wallet's key. It could submit the signed stop-loss exactly once. The chain refused the same order when it was sent too early, changed, cancelled or repeated. It would need a service that is always online.

**Next:** webhook and Telegram messages when an order fills, pauses or triggers.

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
| `backend/taoroute/assistant.py` | What AI assistants can use |
| `backend/tests/` | Backend tests |
| `src/pages/`, `src/components/` | Web terminal (React, TypeScript, Tailwind) |

## License

[MIT](LICENSE)
