import asyncio

import pytest
from fastapi.testclient import TestClient

from taoroute import api
from taoroute.models import TwapRequest
from taoroute.subtensor_client import SubtensorClient

ALICE, BOB = "a" * 32, "b" * 32


@pytest.fixture
def demo(chain, storage, engine, monkeypatch):
    monkeypatch.setenv("LEXEME_PUBLIC_DEMO", "1")
    for name, value in {"DEMO": True, "client": chain, "storage": storage, "engine": engine}.items():
        monkeypatch.setattr(api, name, value)
    http = TestClient(api.app)

    def call(method, path, visitor=None, **kwargs):
        headers = {"X-Lexeme-Visitor": visitor} if visitor else {}
        return http.request(method, path, headers=headers, **kwargs)

    return call


def order(demo, visitor, **changes):
    body = {"netuid": 1, "amountTao": 6, "slices": 2, "intervalBlocks": 1, "dryRun": False, **changes}
    return demo("POST", "/api/twap", visitor, json=body).json()


def balance(demo, visitor):
    wallet = demo("GET", "/api/wallet", visitor).json()
    return wallet["freeTao"], wallet["stakedTao"]


def test_each_visitor_has_their_own_money_jobs_and_trades(demo, engine, chain):
    demo("POST", "/api/wallet/sandbox/topup", ALICE)
    assert (balance(demo, ALICE), balance(demo, BOB), balance(demo, None)) == ((600, 0), (500, 0), (500, 0))

    a, b = order(demo, ALICE), order(demo, BOB, amountTao=4)
    assert [j["id"] for j in demo("GET", "/api/jobs", ALICE).json()] == [a["id"]]
    assert [j["id"] for j in demo("GET", "/api/jobs", BOB).json()] == [b["id"]]
    assert demo("GET", "/api/stats", ALICE).json()["activeJobs"] == 1

    for _ in range(2):
        asyncio.run(engine._tick_all())
        chain.block += 1
    assert (balance(demo, ALICE), balance(demo, BOB)) == ((594, 6), (496, 4))
    assert demo("GET", f"/api/jobs/{a['id']}", ALICE).json()["status"] == "completed"


def test_visitors_cannot_touch_each_others_orders(demo):
    job = order(demo, ALICE)["id"]
    body = {"kind": "limit-stake", "netuid": 1, "targetPrice": 0.001, "amountTao": 1}
    watcher = demo("POST", "/api/watchers", ALICE, json=body).json()["id"]
    assert demo("GET", "/api/watchers", BOB).json() == []
    for method, path in (
        ("GET", f"/api/jobs/{job}"), ("POST", f"/api/jobs/{job}/pause"), ("POST", f"/api/jobs/{job}/resume"),
        ("POST", f"/api/jobs/{job}/abort"), ("POST", f"/api/watchers/{watcher}/pause"),
        ("POST", f"/api/watchers/{watcher}/resume"), ("DELETE", f"/api/watchers/{watcher}"),
    ):
        assert demo(method, path, BOB).status_code == 404, path
    demo("POST", "/api/wallet/sandbox/reset", BOB)
    assert demo("GET", f"/api/jobs/{job}", ALICE).json()["status"] == "running"
    assert demo("POST", f"/api/jobs/{job}/abort", ALICE).json()["status"] == "aborted"


def test_bad_ids_and_health_checks_still_work(demo):
    assert demo("GET", "/api/health").status_code == 200
    assert demo("GET", "/api/wallet", "x' OR 1=1").status_code == 200
    demo("POST", "/api/wallet/sandbox/topup", "short")
    assert balance(demo, None) == (600, 0) and balance(demo, ALICE) == (500, 0)


def test_the_header_does_nothing_on_your_own_computer(demo, chain, engine, storage, monkeypatch):
    monkeypatch.delenv("LEXEME_PUBLIC_DEMO")
    monkeypatch.setattr(api, "DEMO", False)
    monkeypatch.setattr(api, "ALLOWED_HOSTS", {"testserver"})
    http = TestClient(api.app)
    headers = {"Authorization": f"Bearer {api.TOKEN}", "X-Lexeme-Visitor": ALICE}
    assert http.post("/api/wallet/sandbox/topup", headers=headers).json()["freeTao"] == 600
    assert storage.get_state("sandbox_wallet")["freeTao"] == 600
    job = asyncio.run(engine.submit_twap(TwapRequest(netuid=1, amountTao=1, dryRun=False)))
    asyncio.run(engine._tick_all())
    assert storage.get_job(job.id).status == "completed"


def test_everyone_counts_their_own_orders_from_one(demo, storage):
    labels = [order(demo, who)["label"] for who in (ALICE, BOB, ALICE, BOB, ALICE)]
    assert labels == ["J-001", "J-001", "J-002", "J-002", "J-003"]
    assert "walletKey" not in demo("GET", "/api/jobs", ALICE).json()[0]
    demo("POST", "/api/wallet/sandbox/reset", ALICE)
    assert (order(demo, ALICE)["label"], order(demo, BOB)["label"]) == ("J-001", "J-003")

    body = {"kind": "limit-stake", "netuid": 1, "targetPrice": 0.001, "amountTao": 1}
    first, second = (demo("POST", "/api/watchers", ALICE, json=body).json() for _ in range(2))
    demo("DELETE", f"/api/watchers/{second['id']}", ALICE)
    third = demo("POST", "/api/watchers", ALICE, json=body).json()
    assert [w["label"] for w in (first, second, third)] == ["W-001", "W-002", "W-003"]


def test_existing_jobs_are_numbered_once_in_order(storage):
    with storage._connect() as conn:
        conn.execute("ALTER TABLE jobs DROP COLUMN number")
        for i, wallet in enumerate(("sandbox", "local:main", "sandbox")):
            conn.execute(
                "INSERT INTO jobs (id, type, action, netuids_json, network, wallet_key, status, amount_tao, total_slices,"
                " interval_blocks, max_slippage_pct, created_at) VALUES (?, 'TWAP', 'Stake', '[1]', 'testnet', ?,"
                " 'completed', 1, 1, 1, 1, ?)",
                (f"J-{2050 + i}", wallet, f"2026-01-0{i + 1}"),
            )
    for _ in range(2):
        jobs = type(storage)(storage.db_path).list_jobs()
        assert [(j.id, j.walletKey, j.label) for j in reversed(jobs)] == [
            ("J-2050", "sandbox", "J-001"), ("J-2051", "local:main", "J-001"), ("J-2052", "sandbox", "J-002"),
        ]


def test_the_demo_never_opens_a_local_wallet(storage, monkeypatch):
    storage.set_state("active_wallet", {"mode": "local", "walletName": "main"})
    assert SubtensorClient(storage=storage).wallet_key == "local:main"
    monkeypatch.setenv("LEXEME_PUBLIC_DEMO", "1")
    assert SubtensorClient(storage=storage).wallet_key == "sandbox"
