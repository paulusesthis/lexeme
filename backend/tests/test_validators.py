"""Stake goes to a validator that pays, the same one for the whole order, and the user can choose another."""

import asyncio
import json
import time
from contextlib import asynccontextmanager

import pytest

from taoroute.errors import ChainUnavailable, InvalidOrder
from taoroute.models import RebalanceExecuteRequest, TargetWeight, TwapRequest, Validator, WatcherCreate
from taoroute.storage import Storage
from taoroute.subtensor_client import (
    RAO, StakePosition, SubtensorClient, build_stake_call, pubkey_to_ss58, recommend_validator, share_price, ss58_to_pubkey,
    storage_prefix,
)

from test_subnets import FakeNode, name_hex, u64

run = asyncio.run


def validator(hotkey, apy, share, name="", recommended=False):
    return Validator(hotkey=hotkey, name=name, netApy=apy, takePct=0, stakedAlpha=share * 1000, sharePct=share, recommended=recommended)


BEST, OTHER = validator("5Best", 44.0, 10, "Best", True), validator("5Other", 39.0, 30, "Other")


def order(**changes):
    return TwapRequest(**{"netuid": 1, "amountTao": 10, "slices": 3, "intervalBlocks": 1, "dryRun": False, **changes})


@pytest.fixture
def paying(chain):
    chain.validators = {1: [BEST, OTHER], 64: [validator("5Chutes", 40.0, 50, "Chutes", True)]}
    return chain


@pytest.fixture
def sent(paying, monkeypatch):
    """Everything handed over for signing, by a local wallet."""
    calls = []
    paying._wallet_mode, paying._selected_wallet_name = "local", "main"

    async def execute(**k):
        calls.append(k)
        return "0xabc", paying.block

    async def positions(network, address, max_age=10.0):
        return [StakePosition("0x" + "aa" * 32, 1, 5000 * RAO)]

    monkeypatch.setattr(paying, "address_of", lambda name: "5Test")
    monkeypatch.setattr(paying, "get_stake_positions", positions)
    monkeypatch.setattr(paying, "execute_stake_slice", execute)
    return calls


def finish(engine, chain):
    for _ in range(60):
        run(engine._tick_jobs())
        chain.block += 30


@pytest.mark.parametrize(
    "validators, chosen",
    [
        ([validator("tiny", 90, 0.01), validator("solid", 44, 10), validator("big", 35, 31)], "solid"),
        ([validator("a", 44.1, 5), validator("b", 43.9, 10)], "b"),  # Near enough the same: more stake wins
        ([validator("a", 44.1, 10), validator("b", 40.0, 50)], "a"),
        ([validator("a", 5, 0.2), validator("b", 9, 0.1)], "b"),  # Nobody holds much, so any earner will do
        ([validator("a", None, 50), validator("b", 3, 40)], "b"),
        ([validator("a", 0.0, 50)], None),
        ([], None),
    ],
)
def test_recommendation(validators, chosen):
    best = recommend_validator(validators)
    assert (best.hotkey if best else None) == chosen


def test_the_whole_order_goes_to_the_recommended_validator(engine, paying, sent, storage):
    job = run(engine.submit_twap(order()))
    assert (job.validatorName, job.validatorHotkey) == ("Best", "5Best")
    # A better one turning up halfway does not split the stake.
    paying.validators[1] = [validator("5New", 99.0, 20, "New", True), BEST]
    finish(engine, paying)
    assert [k["validator"] for k in sent] == ["5Best"] * 3
    assert storage.get_job(job.id).validatorName == "Best"


def test_the_user_can_choose_another(engine, paying, sent):
    assert run(engine.submit_twap(order(hotkeySs58="5Other"))).validatorName == "Other"
    finish(engine, paying)
    assert {k["validator"] for k in sent} == {"5Other"}


def test_only_validators_that_pay_on_that_subnet_are_accepted(engine, paying, sent, storage):
    for hotkey in ("5Chutes", "5Typo"):
        with pytest.raises(InvalidOrder, match="not paying stakers"):
            run(engine.submit_twap(order(hotkeySs58=hotkey)))
        with pytest.raises(InvalidOrder):
            run(engine.create_watcher(WatcherCreate(kind="limit-stake", netuid=1, targetPrice=0.01, amountTao=1, hotkeySs58=hotkey)))
    assert not storage.list_jobs() and not storage.list_watchers()


def test_unstaking_involves_no_choice(engine, paying, sent):
    assert run(engine.submit_twap(order(direction="unstake", amountTao=100, slices=None))).validatorHotkey == ""


def test_when_validators_cannot_be_read(engine, paying, sent, storage):
    paying.validators = None
    with pytest.raises(ChainUnavailable):
        run(engine.submit_twap(order()))
    assert not storage.list_jobs(), "real stake must not go somewhere unchecked"
    assert run(engine.submit_twap(order(dryRun=True))).status == "dry-run"
    paying._wallet_mode = "sandbox"
    assert run(engine.submit_twap(order())).status == "running"


def test_a_subnet_where_nobody_pays_still_works(engine, paying, sent):
    paying.validators = {}
    assert run(engine.submit_twap(order())).validatorHotkey == ""
    finish(engine, paying)
    assert [k["validator"] for k in sent] == [None] * 3


def test_a_watcher_uses_its_validator_or_the_best_one_left(engine, paying, sent, storage):
    def place(**changes):
        run(engine.create_watcher(WatcherCreate(kind="limit-stake", netuid=1, targetPrice=0.021, amountTao=1, dryRun=False, **changes)))
        run(engine._tick_watchers())
        return storage.list_jobs()[0].validatorName

    assert place(hotkeySs58="5Other") == "Other"
    assert place() == "Best"
    run(engine.create_watcher(WatcherCreate(kind="limit-stake", netuid=1, targetPrice=0.021, amountTao=1, dryRun=False, hotkeySs58="5Other")))
    paying.validators[1] = [BEST]
    run(engine._tick_watchers())
    assert storage.list_jobs()[0].validatorName == "Best"


def test_a_rebalance_lands_with_each_subnets_best(engine, paying, sent, monkeypatch):
    async def wallet(network="testnet"):
        return type("W", (), {"balancesLive": True, "stakedByNetuid": {1: 100.0}})()

    monkeypatch.setattr(paying, "get_wallet", wallet)
    run(engine.submit_rebalance(RebalanceExecuteRequest(targets=[TargetWeight(netuid=1, pct=50), TargetWeight(netuid=64, pct=50)], dryRun=False)))
    finish(engine, paying)
    assert sent and {(k["to_netuid"], k["validator"]) for k in sent} == {(64, "5Chutes")}


def test_the_chosen_validator_reaches_the_transaction():
    name, params = build_stake_call(
        direction="stake", netuid=1, amount_tao=1, max_slippage_pct=0.5, alpha_price=0.02, positions=[],
        from_netuid=None, to_netuid=None, to_alpha_price=0, resolve_hotkey=lambda _n: "5Best",
    )
    assert name == "add_stake_limit" and params["hotkey"] == "5Best"


def test_addresses_match_the_standard_encoding():
    alice = bytes.fromhex("d43593c715fdd31c61141abd04a99fd6822c8558854ccde39a5684e7a56da27d")
    assert pubkey_to_ss58(alice) == "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
    assert ss58_to_pubkey(pubkey_to_ss58(alice)) == alice


@pytest.fixture
def node(monkeypatch):
    node, client = FakeNode(), SubtensorClient()

    @asynccontextmanager
    async def side(_url):
        async def call(method, params):
            node.connections = getattr(node, "connections", 0) + (method == "state_getKeysPaged")
            if node.down:
                raise RuntimeError("down")
            await asyncio.sleep(0)
            return json.loads(json.dumps(node.answer(method, params)))

        yield call

    monkeypatch.setattr(client, "_side_connection", side)
    node.client = client
    node.storage[storage_prefix("Tempo") + "0800"] = "0x6801"
    return node


def add(node, letter, dividend, stake, take=None, name=None):
    """A validator on SN8, with the storage layout the chain uses."""
    import hashlib

    key = letter * 64
    hashed = hashlib.blake2b(bytes.fromhex(key), digest_size=16).hexdigest() + key
    owner = "0" + letter + "1" * 62
    node.storage[storage_prefix("AlphaDividendsPerSubnet") + "0800" + hashed] = u64(int(dividend * RAO))
    node.storage[storage_prefix("TotalHotkeyAlpha") + hashed + "0800"] = u64(int(stake * RAO))
    node.storage[storage_prefix("Owner") + hashed] = "0x" + owner
    if take is not None:
        node.storage[storage_prefix("Delegates") + hashed] = "0x" + int(take * 65535).to_bytes(2, "little").hex()
    if name:
        node.storage[storage_prefix("IdentitiesV2") + hashlib.blake2b(bytes.fromhex(owner), digest_size=16).hexdigest() + owner] = name_hex(name)
    return pubkey_to_ss58(bytes.fromhex(key))


def test_reading_validators_from_the_chain(node):
    best = add(node, "a", 1.2, 20_000, take=0.0, name="tao.bot")
    big = add(node, "b", 2.0, 50_000, take=0.09, name="Yu\u202ema")
    add(node, "c", 0, 9_000, name="Pays nothing")
    add(node, "d", 5.0, 10)
    found = run(node.client.get_validators("testnet", 8))
    assert [(v.hotkey, v.name, v.takePct, v.recommended) for v in found[:2]] == [(best, "tao.bot", 0.0, True), (big, "Yu ma", 9.0, False)]
    assert len(found) == 3 and found[2].takePct == 18.0 and found[2].netApy is None, "an absurd yield is blank, not a winner"
    assert found[0].sharePct == 25.31


def week(node, letter, dividend, daily, growth=0.001, take=0.0, stake=20_000, pools=None):
    """
    A validator with 7 days behind it. `daily` says whether it paid on each day, newest first, and None
    stands for a day before it existed. `pools` is the generation of its share pool on each day.
    """
    hotkey = add(node, letter, dividend, stake, take=take)
    node.head = 100_000
    dividends, alpha, shares, pool = (storage_prefix(i) for i in ("AlphaDividendsPerSubnet", "TotalHotkeyAlpha", "TotalHotkeySharesV2", "AlphaSharePoolEpoch"))
    hashed = next(k for k in node.storage if k.startswith(alpha) and k.endswith(letter * 64 + "0800"))[66:-4]
    price = 1.0
    for day in range(8):
        at = node.storage if day == 0 else node.past.setdefault(node.head - day * 7200, {})
        if day and daily[day - 1] is None:
            break
        # Stake comes and goes from day to day, and the shares with it. Only the price per share counts.
        amount = stake * RAO * (1 + day)
        at[alpha + hashed + "0800"] = u64(int(amount))
        at[shares + hashed + "0800"] = "0x" + (int(amount / price * 1000).to_bytes(16, "little") + (-3).to_bytes(8, "little", signed=True)).hex()
        if pools and pools[day]:
            at[pool + hashed + "0800"] = u64(pools[day])
        if day < 7 and daily[day]:
            price /= 1 + growth
            node.past.setdefault(node.head - (day + 1) * 7200, {})[dividends + hashed] = u64(1)
    return hotkey


def test_share_price_reads_the_chains_number_format():
    # Chutes on SN64, 2026-12-27: the mantissa is a u128 and the exponent a signed power of ten.
    raw = "0xc9e136e90ffe338f1100000000000000faffffffffffffff"
    assert share_price(u64(10**15), raw) == pytest.approx(10**15 / (0x118F33FE0FE936E1C9 * 1e-6))
    for alpha, shares in ((None, raw), (u64(5), None), (u64(0), raw), (u64(5), "0x" + "00" * 24), (u64(5), "0x00")):
        assert share_price(alpha, shares) is None


def test_apy_is_what_stakers_earned_over_the_week(node):
    steady = week(node, "a", 1, [True] * 7)
    patchy = week(node, "b", 1, [True, False, False, True, False, False, True], growth=0.002)
    stopped = week(node, "c", 0, [False, False, True, True, True, True, True], growth=0.004)
    fresh = week(node, "d", 1, [True, True, None], growth=0.05)
    never = week(node, "e", 0, [False] * 7)
    found = {v.hotkey: v for v in run(node.client.get_validators("testnet", 8, recent=True))}
    assert never not in found
    assert {h: (v.daysPaid, v.apyDays, v.paying) for h, v in found.items()} == {
        steady: (7, 7, True), patchy: (3, 7, True), stopped: (5, 7, False), fresh: (2, 2, True),
    }
    assert found[steady].netApy == pytest.approx((1.001**365 - 1) * 100, abs=0.2)
    assert found[patchy].netApy == pytest.approx((1.002 ** (3 * 365 / 7) - 1) * 100, abs=0.2)
    # Not the one that stopped, and not the one with two good days.
    assert [h for h, v in found.items() if v.recommended] == [steady]
    assert stopped not in {v.hotkey for v in run(node.client.get_validators("testnet", 8))}


def test_a_subnet_that_pays_less_than_weekly_uses_its_latest_payout(node):
    week(node, "a", 1.2, [False] * 7)
    node.storage[storage_prefix("Tempo") + "0800"] = "0xffff"
    (found,) = run(node.client.get_validators("testnet", 8))
    assert (found.apyDays, found.daysPaid) == (0, None) and found.netApy == pytest.approx(0.24, abs=0.05)


def test_shares_that_started_over_are_not_compared(node):
    hotkey = week(node, "a", 1, [True] * 7, pools=[2, 2, 2, 1, 1, 1, 1, 1])
    (found,) = run(node.client.get_validators("testnet", 8))
    assert (found.hotkey, found.apyDays, found.daysPaid) == (hotkey, 2, 2)


def test_without_history_the_latest_payout_is_used(node, monkeypatch):
    week(node, "a", 1.2, [True] * 7)

    async def down(*_):
        raise RuntimeError("no history")

    monkeypatch.setattr(node.client, "_read_past_week", down)
    (found,) = run(node.client.get_validators("testnet", 8))
    assert (found.apyDays, found.daysPaid, found.recommended) == (0, None, True) and found.netApy == pytest.approx(55, abs=1)
    saved_at = node.client._cache_validators[("testnet", 8)][0]
    assert time.time() - saved_at > 500, "tried again within a minute, not in ten"


def test_many_visitors_share_one_read_and_an_old_list_survives_failure(node):
    add(node, "a", 1.0, 20_000)
    client = node.client

    async def crowd():
        return await asyncio.gather(*(client.get_validators("testnet", 8) for _ in range(20)))

    assert all(len(v) == 1 for v in run(crowd())) and node.connections == 1
    client._cache_validators[("testnet", 8)] = (0.0, client._cache_validators[("testnet", 8)][1])
    node.down = True
    assert len(run(client.get_validators("testnet", 8))) == 1
    with pytest.raises(ChainUnavailable):
        run(client.get_validators("testnet", 9))


def test_databases_from_before_validators_still_open(storage, engine, paying):
    run(engine.submit_twap(order()))
    with storage._connect() as conn:
        for table, column in (("jobs", "validator_hotkey"), ("jobs", "validator_name"), ("watchers", "validator_hotkey")):
            conn.execute(f"ALTER TABLE {table} DROP COLUMN {column}")
    assert Storage(storage.db_path).list_jobs()[0].validatorName == ""
