"""Changing validator moves all of the stake, never trades in the pool, and never gets in the way of another order."""

import asyncio

import pytest

from taoroute.errors import InvalidOrder, LexemeError, MainnetLocked
from taoroute.models import TwapRequest, Validator, ValidatorChangeRequest
from taoroute.subtensor_client import RAO, StakePosition, build_stake_call, pubkey_to_ss58

run = asyncio.run
FROM, TO, THIRD = (pubkey_to_ss58(bytes([n]) * 32) for n in (1, 2, 3))


def validator(hotkey, name, apy, staked, recommended=False):
    return Validator(hotkey=hotkey, name=name, netApy=apy, takePct=18, stakedAlpha=staked, sharePct=10, recommended=recommended)


@pytest.fixture
def paying(chain):
    chain.validators = {1: [validator(TO, "Best", 44.0, 100, True), validator(FROM, "Largest", 30.0, 900), validator(THIRD, "Third", 20.0, 50)]}
    return chain


def change(**fields):
    return ValidatorChangeRequest(**{"netuid": 1, "dryRun": False, **fields})


def stake(engine, chain, tao, hotkey=None, direction="stake"):
    run(engine.submit_twap(TwapRequest(netuid=1, direction=direction, amountTao=tao, slices=1, dryRun=False, hotkeySs58=hotkey, autoPause=False)))
    settle(engine, chain)


def settle(engine, chain):
    for _ in range(3):
        run(engine._tick_jobs())
        chain.block += 1


def held(chain):
    return {h.name: h.amountTao for h in run(chain.get_holdings("testnet", 1))}


def call(positions, sale=("0xaa", 5 * RAO)):
    return build_stake_call(
        direction="validator", netuid=7, amount_tao=1, max_slippage_pct=0, alpha_price=0.02, positions=positions,
        from_netuid=None, to_netuid=None, to_alpha_price=0.02, resolve_hotkey=lambda n: "5To", sale=sale,
    )


def test_the_call_moves_everything_held_there_now():
    positions = [StakePosition("0xaa", 7, 6 * RAO), StakePosition("0xbb", 7, 9 * RAO), StakePosition("0xaa", 8, 4 * RAO)]
    assert call(positions) == ("move_stake", {
        "origin_hotkey": "0xaa", "destination_hotkey": "5To", "origin_netuid": 7, "destination_netuid": 7, "alpha_amount": 6 * RAO,
    })
    with pytest.raises(LexemeError, match="no longer with that validator"):
        call(positions[1:])


def test_a_change_in_the_sandbox(engine, paying, storage):
    stake(engine, paying, 20, FROM)
    assert held(paying) == {"Largest": 20}
    free = run(paying.get_wallet("testnet")).freeTao
    job = run(engine.submit_validator_change(change()))
    assert (job.type, job.validatorName, job.amountTao, job.totalSlices) == ("Validator", "Best", 20, 1)
    settle(engine, paying)
    job = storage.get_job(job.id)
    assert job.status == "completed" and job.log[0].slippagePct == 0
    assert held(paying) == {"Best": 20}
    wallet = run(paying.get_wallet("testnet"))
    assert (wallet.freeTao, wallet.stakedByNetuid[1]) == (free, 20)  # Nothing was bought or sold


def test_only_the_chosen_validator_is_moved(engine, paying):
    stake(engine, paying, 10, FROM)
    stake(engine, paying, 30, THIRD)
    with pytest.raises(InvalidOrder, match="several validators"):
        run(engine.submit_validator_change(change()))
    run(engine.submit_validator_change(change(fromHotkey=FROM)))
    settle(engine, paying)
    assert held(paying) == pytest.approx({"Third": 30, "Best": 10}, abs=0.001)
    run(engine.submit_validator_change(change(toHotkey=FROM, fromHotkey=THIRD)))
    settle(engine, paying)
    assert held(paying) == pytest.approx({"Largest": 30, "Best": 10}, abs=0.001)


def test_sandbox_validators_follow_the_stake(engine, paying):
    paying.reset_sandbox(seed_portfolio=True)  # 150 TAO on this subnet that nobody chose a validator for
    assert held(paying) == {"Largest": 150}
    stake(engine, paying, 50, TO)
    assert held(paying) == pytest.approx({"Largest": 150, "Best": 50}, abs=0.001)
    stake(engine, paying, 100, direction="unstake")
    assert held(paying) == pytest.approx({"Largest": 75, "Best": 25}, abs=0.001)
    run(engine.submit_validator_change(change()))
    settle(engine, paying)
    assert held(paying) == {"Best": 100}
    paying.reset_sandbox()
    assert held(paying) == {}


def test_the_apy_shown_is_what_the_held_validators_pay(engine, paying):
    stake(engine, paying, 20, FROM)
    assert run(paying.get_held_yields("testnet")) == {1: 30.0}
    run(engine.submit_validator_change(change()))
    settle(engine, paying)
    assert run(paying.get_held_yields("testnet")) == {1: 44.0}
    stake(engine, paying, 60, THIRD)
    assert run(paying.get_held_yields("testnet")) == {1: 26.0}  # 20 TAO at 44% and 60 at 20%
    # It missed the latest payout, but it did earn something this week.
    paying.validators[1][2] = validator(THIRD, "Third", 12.0, 50).model_copy(update={"paying": False})
    assert run(paying.get_held_yields("testnet")) == {1: 20.0}
    assert {h.name: h.paying for h in run(paying.get_holdings("testnet", 1))} == {"Third": False, "Best": True}
    with pytest.raises(InvalidOrder, match="not paying stakers"):
        run(engine.submit_validator_change(change(toHotkey=THIRD, fromHotkey=TO)))
    paying.validators[1] = []
    assert run(paying.get_held_yields("testnet")) == {1: 0.0}
    paying.validators = None
    assert run(paying.get_held_yields("testnet")) == {1: None}


def test_a_dry_run_moves_nothing(engine, paying):
    stake(engine, paying, 20, FROM)
    job = run(engine.submit_validator_change(change(dryRun=True)))
    settle(engine, paying)
    assert job.status == "dry-run" and len(job.log) == 1
    assert held(paying) == {"Largest": 20}


def test_refusals(engine, paying, storage):
    def refused(words, error=InvalidOrder, **fields):
        before = len(storage.list_jobs())
        with pytest.raises(error, match=words):
            run(engine.submit_validator_change(change(**fields)))
        assert len(storage.list_jobs()) == before

    refused("nothing staked")
    stake(engine, paying, 20, TO)
    refused("already with that validator")
    refused("already with that validator", fromHotkey=TO)
    refused("nothing staked with that validator", fromHotkey=THIRD)
    refused("not paying stakers", toHotkey="5Typo")
    paying._wallet_mode = "local"
    refused("dry-run only", MainnetLocked, network="finney")
    paying._wallet_mode = "sandbox"
    paying.validators[1] = []
    refused("No validator on SN1")


def test_another_order_on_the_subnet_goes_first(engine, paying, storage):
    stake(engine, paying, 20, FROM)
    other = run(engine.submit_twap(TwapRequest(netuid=1, direction="unstake", amountTao=5, slices=5, dryRun=False)))
    with pytest.raises(InvalidOrder, match="still trading on SN1"):
        run(engine.submit_validator_change(change()))
    storage.update_job_status(other.id, "aborted")
    run(engine.submit_validator_change(change()))


def test_a_real_wallet_moves_what_the_chain_says_it_holds(engine, paying, monkeypatch, storage):
    sent = []
    paying._wallet_mode, paying._selected_wallet_name = "local", "main"

    async def positions(network, address, max_age=10.0):
        return [StakePosition("0x" + "01" * 32, 1, 500 * RAO), StakePosition("0x" + "01" * 32, 64, 9 * RAO)]

    async def execute(**k):
        sent.append(k)
        assert storage.list_jobs()[0].inFlight == 1  # A crash here pauses the job instead of sending it twice
        return "0xabc", paying.block

    monkeypatch.setattr(paying, "address_of", lambda name: "5Test")
    monkeypatch.setattr(paying, "get_stake_positions", positions)
    monkeypatch.setattr(paying, "execute_stake_slice", execute)
    job = run(engine.submit_validator_change(change()))
    settle(engine, paying)
    assert [(k["direction"], k["netuid"], k["sale"], k["validator"]) for k in sent] == [("validator", 1, ("0x" + "01" * 32, 500 * RAO), TO)]
    assert storage.get_job(job.id).status == "completed" and storage.get_job(job.id).amountTao == 10
