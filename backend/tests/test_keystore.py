import json

import pytest

from taoroute import keystore
from taoroute.errors import WalletError

PHRASE, PASS = "alpha bravo charlie delta", "correct horse"


def legacy(root):
    (root / "old").mkdir(parents=True)
    path = root / "old" / keystore.KEY_FILENAME
    path.write_text(json.dumps({"ss58Address": "5abc", "mnemonic": PHRASE}))
    return path


def test_new_keys_are_encrypted_and_never_overwritten(wallets):
    folder = keystore.save_new_key("main", PHRASE, "5abc", b"\x01" * 32, PASS)
    assert not any("bravo" in f.read_text() for f in folder.iterdir())
    assert keystore.load_mnemonic("main", PASS) == PHRASE
    with pytest.raises(WalletError, match="Wrong passphrase"):
        keystore.load_mnemonic("main", "wrong horse!")
    with pytest.raises(WalletError, match="locked"):
        keystore.load_mnemonic("main")
    with pytest.raises(WalletError, match="already exists"):
        keystore.save_new_key("main", "other", "5def", b"\x02" * 32, PASS)


def test_old_plaintext_keys_can_be_encrypted_in_place(wallets):
    path = legacy(wallets)
    before = path.read_text()
    assert keystore.load_mnemonic("old") == PHRASE
    with pytest.raises(WalletError):
        keystore.encrypt_existing_key("old", "short")
    assert path.read_text() == before
    keystore.encrypt_existing_key("old", PASS)
    assert "bravo" not in path.read_text() and keystore.load_mnemonic("old", PASS) == PHRASE
    assert [f.name for f in path.parent.iterdir()] == [keystore.KEY_FILENAME]


def test_plaintext_keys_cannot_sign_on_mainnet(chain, wallets, monkeypatch):
    legacy(wallets)
    monkeypatch.setenv("LEXEME_ALLOW_MAINNET", "1")
    with pytest.raises(WalletError, match="Encrypt this key"):
        chain._signing_mnemonic("finney", "old")
    keystore.encrypt_existing_key("old", PASS)
    with pytest.raises(WalletError, match="locked"):
        chain._signing_mnemonic("finney", "old")
    chain.unlock_wallet("old", PASS)
    assert chain._signing_mnemonic("finney", "old") == PHRASE


@pytest.mark.parametrize("name", ["../evil", "a/b", "a\\b", "..", "", "C:x"])
def test_wallet_names_cannot_escape_the_folder(name):
    with pytest.raises(WalletError):
        keystore.wallet_dir(name)
