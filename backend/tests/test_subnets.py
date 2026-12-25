"""The subnet list and names come from the chain, not from a list in the code."""

import asyncio
import json

import pytest

from taoroute.subtensor_client import (
    RAO, SubtensorClient, decode_subnet_name, paged_keys, reserve_keys, storage_key_u16_blake2_concat,
    storage_key_u16_identity, storage_prefix,
)

run = asyncio.run


def name_hex(text):
    raw = text.encode() if isinstance(text, str) else text
    return "0x" + (bytes([len(raw) << 2]) + raw + b"\x00\x00").hex()


def u64(n):
    return "0x" + n.to_bytes(8, "little").hex()


class FakeNode:
    """Answers storage reads from a dictionary, the way a Subtensor node would."""

    def __init__(self):
        self.storage, self.reads, self.down = {}, [], False

    def subnet(self, netuid, tao=100, alpha=1000, enabled="0x01", mechanism="0x0100", name=None):
        self.storage[storage_key_u16_identity("SubtensorModule", "SubtokenEnabled", netuid)] = enabled
        self.storage[storage_key_u16_identity("SubtensorModule", "SubnetMechanism", netuid)] = mechanism
        for key, value in zip(reserve_keys(netuid), (tao, alpha)):
            self.storage[key] = u64(int(value * RAO))
        if name is not None:
            self.storage[storage_key_u16_blake2_concat("SubtensorModule", "SubnetIdentitiesV3", netuid)] = name_hex(name)

    async def batch(self, network, calls, timeout=8.0):
        if self.down:
            raise RuntimeError("down")
        return [self.answer(*call) for call in calls]

    def answer(self, method, params):
        self.reads.append((method, params))
        if method == "chain_getHeader":
            return {"number": "0x10"}
        if method == "state_getKeysPaged":
            prefix, count, after = params
            return sorted(k for k in self.storage if k.startswith(prefix) and (after is None or k > after))[:count]
        return [{"changes": [[k, self.storage.get(k)] for k in params[0]]}]


@pytest.fixture
def node(monkeypatch):
    node = FakeNode()
    client = SubtensorClient()
    monkeypatch.setattr(client, "_rpc_batch", node.batch)
    node.client = client
    return node


def test_lists_every_tradable_subnet_with_its_on_chain_name(node):
    node.subnet(0, mechanism="0x0000", name="root")
    node.subnet(8, name="Vanta", tao=300, alpha=600)
    node.subnet(120, name="Affine")
    node.subnet(300)
    node.subnet(44, enabled="0x00", name="Closed")
    node.subnet(45, enabled=None, name="Not started")
    node.subnet(46, mechanism="0x0000", name="Stable")
    node.subnet(47, tao=0.5, name="Empty")
    pools = run(node.client.get_live_pools("testnet"))
    assert {n: p.name for n, p in pools.items()} == {8: "Vanta", 120: "Affine", 300: ""}
    assert (pools[8].alphaPrice, pools[8].liquidityTao) == (0.5, 300.0)


def test_renames_and_new_subnets_appear_without_a_code_change(node):
    node.subnet(8, name="PTN")
    client = node.client
    assert run(client.get_live_pools("testnet"))[8].name == "PTN"
    node.subnet(8, name="Vanta")
    node.subnet(9, name="New")
    client._cache_subnets["testnet"] = (0.0, client._cache_subnets["testnet"][1])
    assert {n: p.name for n, p in run(client.get_live_pools("testnet", max_age=0)).items()} == {8: "Vanta", 9: "New"}


def test_an_old_list_is_kept_if_refreshing_it_fails(node, monkeypatch):
    node.subnet(8, name="Vanta")
    client = node.client
    run(client.get_live_pools("testnet"))
    client._cache_subnets["testnet"] = (0.0, client._cache_subnets["testnet"][1])
    node.down = True
    assert run(client._tradable_subnets("testnet")) == {8: "Vanta"}
    # Without live reserves, sample prices are shown and never named after a real subnet.
    pools = run(client.get_pools("testnet", max_age=0))
    assert all(p.source == "fallback" and p.name == "" for p in pools)


def test_a_slice_only_reads_the_pools_it_needs(node):
    for netuid in range(1, 40):
        node.subnet(netuid)
    client = node.client
    run(client._tradable_subnets("testnet"))
    node.reads.clear()
    assert set(run(client.get_live_pools("testnet", max_age=3, only={5, 9}))) == {5, 9}
    assert len(node.reads[-1][1][0]) == 4
    assert "testnet" not in client._cache_pools, "a partial read must not replace the full list"


def test_more_than_one_page_of_subnets(node):
    for netuid in range(1, 2300):
        node.subnet(netuid)

    async def call(method, params):
        return node.answer(method, params)

    assert len(run(paged_keys(call, storage_prefix("SubtokenEnabled")))) == 2299


@pytest.mark.parametrize(
    "raw, shown",
    [
        ("  Data   Universe ", "Data Universe"),
        ("Van\u202eta\u200b", "Van ta"),
        ("a\nb\x00c", "a b c"),
        (b"ok\xff", "ok\ufffd"),
        ("x" * 60, "x" * 32),
        ("", ""),
    ],
)
def test_names_are_made_safe_to_show(raw, shown):
    assert decode_subnet_name(name_hex(raw)) == shown


def test_yields_are_worked_out_for_any_subnet(node, monkeypatch):
    from contextlib import asynccontextmanager

    node.subnet(120, name="Affine")
    hotkey = "ab" * 16 + "cd" * 32
    suffix = (120).to_bytes(2, "little").hex()
    node.storage[storage_prefix("AlphaDividendsPerSubnet") + suffix + hotkey] = u64(10**9)
    node.storage[storage_prefix("AlphaDividendsPerSubnet") + "0900" + hotkey] = u64(10**9)
    node.storage[storage_prefix("TotalHotkeyAlpha") + hotkey + suffix] = u64(20_000 * 10**9)
    node.storage[storage_prefix("Delegates") + hotkey] = "0x0000"
    node.storage[storage_key_u16_identity("SubtensorModule", "Tempo", 120)] = "0x6801"

    @asynccontextmanager
    async def side(_url):
        async def call(method, params):
            return json.loads(json.dumps(node.answer(method, params)))

        yield call

    monkeypatch.setattr(node.client, "_side_connection", side)
    assert run(node.client._fetch_yields("testnet")) == {120: {"netApy": 43.9, "rawApy": 43.9}}
