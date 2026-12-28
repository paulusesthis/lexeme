import pytest
from fastapi.testclient import TestClient

from taoroute import api

AUTH = {"Authorization": f"Bearer {api.TOKEN}"}


@pytest.fixture
def http():
    # Not used as a context manager, so the background daemon never starts.
    return TestClient(api.app, base_url="http://127.0.0.1:8000")


def test_token_is_required(http):
    assert len(api.TOKEN) > 30
    assert http.get("/api/jobs").status_code == 401
    assert http.get("/api/jobs", headers={"Authorization": "Bearer nope"}).status_code == 401
    assert http.get("/api/jobs", headers=AUTH).status_code == 200


def test_other_websites_are_refused_even_with_the_token(http):
    for origin in ("https://evil.example", "null"):
        assert http.post("/api/jobs/J-1/abort", headers={**AUTH, "Origin": origin}).status_code == 403
        preflight = http.options("/api/twap", headers={"Origin": origin, "Access-Control-Request-Method": "POST"})
        assert "access-control-allow-origin" not in preflight.headers
    ok = http.get("/api/jobs", headers={**AUTH, "Origin": "http://localhost:5173"})
    assert ok.status_code == 200 and ok.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_dns_rebinding_is_refused(http):
    assert http.get("/api/jobs", headers={**AUTH, "Host": "evil.example:8000"}).status_code == 403


def test_mainnet_lock_reaches_the_api(http, monkeypatch):
    monkeypatch.setattr(api.client, "_wallet_mode", "local")
    body = {"network": "finney", "netuid": 1, "amountTao": 1, "dryRun": False}
    reply = http.post("/api/twap", json=body, headers=AUTH)
    assert reply.status_code == 403 and "dry-run only" in reply.json()["detail"]


def test_public_demo_has_no_wallets_or_signing(http, chain, monkeypatch):
    monkeypatch.setattr(api, "DEMO", True)
    monkeypatch.setenv("LEXEME_PUBLIC_DEMO", "1")
    monkeypatch.setenv("LEXEME_ALLOW_MAINNET", "1")
    assert http.get("/api/jobs", headers={"Host": "demo.example", "Origin": "https://site.example"}).status_code == 200
    assert http.post("/api/wallet/select", json={"mode": "local", "walletName": "main"}).status_code == 409
    with pytest.raises(RuntimeError):
        chain._signing_mnemonic("testnet", "main")
