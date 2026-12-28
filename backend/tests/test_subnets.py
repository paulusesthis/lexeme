"""The subnet list and names come from the chain, not from a list in the code."""

import asyncio
import json

import pytest

from taoroute.engine import ExecutionEngine
from taoroute.errors import InvalidOrder
from taoroute.models import TwapRequest, WatcherCreate
from taoroute.subtensor_client import (
    RAO, SubnetIdentity, SubtensorClient, decode_subnet_identity, paged_keys, reserve_keys, storage_key_u16_blake2_concat,
    storage_key_u16_identity, storage_prefix,
)

run = asyncio.run


def name_hex(text, logo=""):
    """An on-chain identity: name, five fields we skip, the logo link, and one more."""
    raw = b""
    for field in (text, "https://repo", "", "", "", "A description", logo, "more"):
        data = field.encode() if isinstance(field, str) else field
        raw += (((len(data) << 2) | 1).to_bytes(2, "little") if len(data) > 63 else bytes([len(data) << 2])) + data
    return "0x" + raw.hex()


def u64(n):
    return "0x" + n.to_bytes(8, "little").hex()


class FakeNode:
    """Answers storage reads from a dictionary, the way a Subtensor node would."""

    def __init__(self):
        self.storage, self.reads, self.down = {}, [], False
        self.head, self.past = 16, {}  # Storage at earlier blocks, by block number

    def subnet(self, netuid, tao=100, alpha=1000, enabled="0x01", mechanism="0x0100", name=None, logo=""):
        self.storage[storage_key_u16_identity("SubtensorModule", "NetworksAdded", netuid)] = "0x01"
        self.storage[storage_key_u16_identity("SubtensorModule", "SubtokenEnabled", netuid)] = enabled
        self.storage[storage_key_u16_identity("SubtensorModule", "SubnetMechanism", netuid)] = mechanism
        for key, value in zip(reserve_keys(netuid), (tao, alpha)):
            self.storage[key] = u64(int(value * RAO))
        if name is not None:
            self.storage[storage_key_u16_blake2_concat("SubtensorModule", "SubnetIdentitiesV3", netuid)] = name_hex(name, logo)

    async def batch(self, network, calls, timeout=8.0):
        if self.down:
            raise RuntimeError("down")
        return [self.answer(*call) for call in calls]

    def answer(self, method, params):
        self.reads.append((method, params))
        if method == "chain_getHeader":
            return {"number": hex(self.head)}
        if method == "chain_getBlockHash":
            return f"block {params[0]}"
        at = next((p for p in params if isinstance(p, str) and p.startswith("block ")), None)
        storage = self.past.get(int(at[6:]), {}) if at else self.storage
        if method == "state_getKeysPaged":
            prefix, count, after = params[:3]
            return sorted(k for k in storage if k.startswith(prefix) and (after is None or k > after))[:count]
        return [{"changes": [[k, storage.get(k)] for k in params[0]]}]


@pytest.fixture
def node(monkeypatch):
    node = FakeNode()
    client = SubtensorClient()
    monkeypatch.setattr(client, "_rpc_batch", node.batch)
    node.client = client
    return node


def test_lists_every_tradable_subnet_with_its_on_chain_name(node):
    node.subnet(0, mechanism="0x0000", name="root")
    node.subnet(8, name="Vanta", tao=300, alpha=600, logo="https://vanta.example/logo.png")
    node.subnet(120, name="Affine")
    node.subnet(300)
    node.subnet(44, enabled="0x00", name="Closed")
    node.subnet(45, enabled=None, name="Not started")
    node.subnet(46, mechanism="0x0000", name="Stable")
    node.subnet(47, tao=0.5, name="Empty")
    pools = run(node.client.get_live_pools("testnet"))
    assert {n: p.name for n, p in pools.items()} == {8: "Vanta", 120: "Affine", 300: ""}
    assert (pools[8].alphaPrice, pools[8].liquidityTao) == (0.5, 300.0)
    assert {n: p.logoUrl for n, p in pools.items()} == {8: "https://vanta.example/logo.png", 120: "", 300: ""}


def test_locked_subnets_are_listed_but_can_never_be_traded(node, storage):
    node.subnet(8, name="Vanta")
    node.subnet(44, enabled="0x00", name="Closed", tao=0.4)
    node.subnet(45, enabled=None, name="Not started")
    client = node.client
    assert {p.netuid: p.stakingOpen for p in run(client.get_pools("testnet"))} == {8: True, 44: False, 45: False}
    assert set(run(client.get_live_pools("testnet"))) == {8}
    client._cache_pools.clear()
    assert run(client.get_live_pools("testnet", max_age=0, only={44})) == {}
    engine = ExecutionEngine(client, storage)
    for change in ({"dryRun": True}, {"dryRun": False}, {"direction": "unstake"}):
        with pytest.raises(InvalidOrder, match="not open for trading"):
            run(engine.submit_twap(TwapRequest(netuid=45, amountTao=1, **change)))
    with pytest.raises(InvalidOrder):
        run(engine.create_watcher(WatcherCreate(kind="limit-stake", netuid=44, targetPrice=1, amountTao=1)))
    # Once it opens, it trades, without a restart.
    node.subnet(45, name="Started")
    client._cache_subnets.clear()
    client._cache_pools.clear()
    assert set(run(client.get_live_pools("testnet"))) == {8, 45}


def test_renames_and_new_subnets_appear_without_a_code_change(node):
    node.subnet(8, name="PTN")
    client = node.client
    assert run(client.get_live_pools("testnet"))[8].name == "PTN"
    node.subnet(8, name="Vanta")
    node.subnet(9, name="New")
    client._cache_subnets["testnet"] = (0.0, client._cache_subnets["testnet"][1])

    async def twice():
        # The old list is used while the new one is read, so nobody waits for names.
        names = []
        for _ in range(2):
            names.append({n: p.name for n, p in (await client.get_live_pools("testnet", max_age=0)).items()})
            await client._reads[("subnets", "testnet")]
        return names

    assert run(twice()) == [{8: "PTN"}, {8: "Vanta", 9: "New"}]


def test_an_old_list_is_kept_if_refreshing_it_fails(node, monkeypatch):
    node.subnet(8, name="Vanta")
    client = node.client
    run(client.get_live_pools("testnet"))
    client._cache_subnets["testnet"] = (0.0, client._cache_subnets["testnet"][1])
    node.down = True
    assert run(client._subnets("testnet")) == {8: SubnetIdentity("Vanta")}
    # Without live reserves, sample prices are shown and never named after a real subnet.
    pools = run(client.get_pools("testnet", max_age=0))
    assert all(p.source == "fallback" and p.name == "" for p in pools)


def test_a_slice_only_reads_the_pools_it_needs(node):
    for netuid in range(1, 40):
        node.subnet(netuid)
    client = node.client
    run(client._subnets("testnet"))
    node.reads.clear()
    assert set(run(client.get_live_pools("testnet", max_age=3, only={5, 9}))) == {5, 9}
    assert len(node.reads[-1][1][0]) == 4
    assert "testnet" not in client._cache_pools, "a partial read must not replace the full list"


def test_more_than_one_page_of_subnets(node):
    for netuid in range(1, 2300):
        node.subnet(netuid)

    async def call(method, params):
        return node.answer(method, params)

    assert len(run(paged_keys(call, storage_prefix("NetworksAdded")))) == 2299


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
    assert decode_subnet_identity(name_hex(raw)).name == shown


def test_missing_or_short_identities():
    assert decode_subnet_identity(None) == SubnetIdentity("", "")
    assert decode_subnet_identity("0x0c616263") == SubnetIdentity("abc", "")


@pytest.mark.parametrize(
    "link, kept",
    [
        ("https://x.example/a.png?v=1", True),
        (" https://x.example/a.png ", True),
        ("https://" + "a" * 60 + ".example/" + "b" * 200, True),
        ("http://x.example/a.png", False),
        ("javascript:alert(1)", False),
        ("data:image/svg+xml,<svg/>", False),
        ("https://localhost/a.png", False),
        ("https://192.168.1.1/a.png", False),
        ("https://[::1]/a.png", False),
        ("https://2130706433/a.png", False),
        ("https://router.local/a.png", False),
        ("https://glyph.testnet.local/a.png", False),
        ("https://x.example:8443/a.png", False),
        ("https://user:pass@x.example/a.png", False),
        ('https://x.example/a.png" onerror="x', False),
        ("https://x.example/" + "a" * 600, False),
        ("https://[bad/a.png", False),
        ("-", False),
        ("", False),
    ],
)
def test_only_public_https_logos_are_passed_on(link, kept):
    assert decode_subnet_identity(name_hex("n", link)).logo_url == (link.strip() if kept else "")


def test_github_page_links_point_at_the_image():
    page = "https://github.com/org/repo/blob/main/img/logo.png"
    assert decode_subnet_identity(name_hex("n", page)).logo_url == "https://raw.githubusercontent.com/org/repo/main/img/logo.png"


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

    # With a week of history, that week decides: 1% more Alpha per share over 7 days.
    def shares(n):
        return "0x" + (n.to_bytes(16, "little") + (0).to_bytes(8, "little", signed=True)).hex()

    node.head = 60_000
    stake, count = (storage_prefix(item) + hotkey + suffix for item in ("TotalHotkeyAlpha", "TotalHotkeySharesV2"))
    node.storage[count] = shares(20_000 * 10**9)
    node.past[node.head - 7 * 7200] = {stake: u64(5_000 * 10**9), count: shares(5_050 * 10**9)}
    week = round((1.01 ** (365 / 7) - 1) * 100, 1)
    assert run(node.client._fetch_yields("testnet")) == {120: {"netApy": week, "rawApy": week}}


def test_a_side_connection_answers_many_calls_at_once_and_fails_cleanly():
    import asyncio

    import websockets

    async def node(ws):
        held = [json.loads(await ws.recv()) for _ in range(3)]
        for request in reversed(held):  # Answers may come back in any order.
            await ws.send(json.dumps({"id": request["id"], "result": request["params"][0] * 2}))
        refused = json.loads(await ws.recv())
        await ws.send(json.dumps({"id": refused["id"], "error": {"message": "no"}}))
        await ws.recv()
        await ws.close()  # Hangs up on the last question.

    async def go():
        async with websockets.serve(node, "127.0.0.1", 0) as server:
            port = server.sockets[0].getsockname()[1]
            async with SubtensorClient()._side_connection(f"ws://127.0.0.1:{port}") as call:
                assert await asyncio.gather(*(call("double", [n]) for n in (1, 2, 3))) == [2, 4, 6]
                with pytest.raises(RuntimeError, match="no"):
                    await call("refused", [0])
                for _ in range(2):
                    with pytest.raises(RuntimeError, match="closed the connection"):
                        await asyncio.wait_for(call("unanswered", [0]), 5)

    run(go())
