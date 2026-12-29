from __future__ import annotations


class LexemeError(RuntimeError):
    """An expected failure whose message is safe to show the user."""

    status_code = 400


class InvalidOrder(LexemeError):
    status_code = 400


class MainnetLocked(LexemeError):
    status_code = 403


class WalletError(LexemeError):
    status_code = 409


class ChainUnavailable(LexemeError):
    """Live chain data could not be read, so nothing may trade on it."""

    status_code = 503


class WalletSwitched(LexemeError):
    """The selected wallet changed while a slice was being prepared. Nothing was sent."""

    status_code = 409


class OrderStopped(LexemeError):
    """The order was paused or aborted while a slice was being prepared. Nothing was sent."""

    status_code = 409


class SlippageExceeded(LexemeError):
    """The chain rejected a slice because the price moved past its limit. Safe to retry."""

    status_code = 409
