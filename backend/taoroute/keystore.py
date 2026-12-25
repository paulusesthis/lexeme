"""Coldkey storage: mnemonics are encrypted at rest with Argon2id + XSalsa20-Poly1305."""

from __future__ import annotations

import base64
import json
import os
import re
from pathlib import Path
from typing import Literal, Optional

from nacl.exceptions import CryptoError
from nacl.pwhash import argon2id
from nacl.secret import SecretBox
from nacl.utils import random as random_bytes

from .errors import WalletError

KeyFormat = Literal["none", "plaintext", "encrypted"]

KEY_FILENAME = "coldkey.lexeme.json"
MIN_PASSPHRASE_LENGTH = 8
_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}")


def wallets_root() -> Path:
    return Path(os.path.expanduser("~/.bittensor/wallets"))


def wallet_dir(name: str) -> Path:
    # Names arrive over HTTP and become paths, so never allow separators or "..".
    if not _NAME.fullmatch(name):
        raise WalletError("Wallet names may only use letters, numbers, dots, dashes and underscores.")
    return wallets_root() / name


def key_path(name: str) -> Path:
    return wallet_dir(name) / KEY_FILENAME


def _read(name: str) -> Optional[dict]:
    path = key_path(name)
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise WalletError(f"Could not read the key file for '{name}'.") from exc


def key_format(name: str) -> KeyFormat:
    try:
        data = _read(name)
    except WalletError:
        return "none"
    if not data:
        return "none"
    return "encrypted" if "ciphertext" in data else "plaintext"


def _encrypt(mnemonic: str, ss58: str, passphrase: str) -> dict:
    if len(passphrase) < MIN_PASSPHRASE_LENGTH:
        raise WalletError(f"Use a passphrase of at least {MIN_PASSPHRASE_LENGTH} characters.")
    salt = random_bytes(argon2id.SALTBYTES)
    ops, mem = argon2id.OPSLIMIT_MODERATE, argon2id.MEMLIMIT_MODERATE
    key = argon2id.kdf(SecretBox.KEY_SIZE, passphrase.encode(), salt, opslimit=ops, memlimit=mem)
    return {
        "version": 1,
        "ss58Address": ss58,
        "kdf": "argon2id",
        "opslimit": ops,
        "memlimit": mem,
        "salt": base64.b64encode(salt).decode(),
        "ciphertext": base64.b64encode(bytes(SecretBox(key).encrypt(mnemonic.encode()))).decode(),
    }


def _decrypt(data: dict, passphrase: str) -> str:
    key = argon2id.kdf(
        SecretBox.KEY_SIZE,
        passphrase.encode(),
        base64.b64decode(data["salt"]),
        opslimit=int(data["opslimit"]),
        memlimit=int(data["memlimit"]),
    )
    try:
        return SecretBox(key).decrypt(base64.b64decode(data["ciphertext"])).decode()
    except CryptoError as exc:
        raise WalletError("Wrong passphrase.") from exc


def _write_atomic(path: Path, payload: dict) -> None:
    """Replace in one step, so a crash can never leave a half-written key."""
    tmp = path.with_name(path.name + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(json.dumps(payload, indent=2))
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(tmp, path)


def save_new_key(name: str, mnemonic: str, ss58: str, public_key: bytes, passphrase: str) -> Path:
    directory = wallet_dir(name)
    # Replacing a coldkey can lose funds, including one made by btcli, so never overwrite.
    if any((directory / f).exists() for f in (KEY_FILENAME, "coldkey", "coldkeypub.txt")):
        raise WalletError(f"A wallet named '{name}' already exists. Choose another name.")
    payload = _encrypt(mnemonic, ss58, passphrase)
    directory.mkdir(parents=True, exist_ok=True)
    _write_atomic(directory / KEY_FILENAME, payload)
    pub = "0x" + public_key.hex()
    _write_atomic(directory / "coldkeypub.txt", {"accountId": pub, "publicKey": pub, "ss58Address": ss58})
    return directory


def encrypt_existing_key(name: str, passphrase: str) -> None:
    data = _read(name)
    if not data:
        raise WalletError(f"'{name}' has no Lexeme key file to encrypt.")
    if "ciphertext" in data:
        raise WalletError(f"'{name}' is already encrypted.")
    payload = _encrypt(data["mnemonic"], data.get("ss58Address", ""), passphrase)
    # Prove the new file can be opened before the plaintext one is replaced.
    if _decrypt(payload, passphrase) != data["mnemonic"]:
        raise WalletError("Encryption check failed. The original key file was left unchanged.")
    _write_atomic(key_path(name), payload)


def load_mnemonic(name: str, passphrase: Optional[str] = None) -> str:
    data = _read(name)
    if not data:
        raise WalletError(f"'{name}' has no Lexeme key file, so it cannot sign.")
    if "ciphertext" not in data:
        return data["mnemonic"]
    if not passphrase:
        raise WalletError(f"Wallet '{name}' is locked. Unlock it with its passphrase first.")
    return _decrypt(data, passphrase)
