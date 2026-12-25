"""Stake goes to a validator that pays, the same one for the whole order, and the user can choose another."""

import asyncio
import json
from contextlib import asynccontextmanager

import pytest

from taoroute.errors import ChainUnavailable, InvalidOrder
from taoroute.models import RebalanceExecuteRequest, TargetWeight, TwapRequest, Validator, WatcherCreate
from taoroute.storage import Storage
from taoroute.subtensor_client import (
    RAO, StakePosition, SubtensorClient, build_stake_call, pubkey_to_ss58, recommend_validator, ss58_to_pubkey, storage_prefix,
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
