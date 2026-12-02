"""Pytest suite for Module B: Decision Engine."""

from __future__ import annotations

import math
from datetime import date, timedelta

import pytest

from engine import EngineConfig, run


TODAY = date(2026, 12, 2)
SUPPLIER_RULES = {
    "ACI": 90,
    "SQUARE": 60,
    "NO_RETURN": None,
}


def _batch(
    batch_id: str = "B1",
    item_id: str = "I1",
    name: str = "Paracetamol 500mg",
    supplier_id: str = "ACI",
    qty: int = 100,
    cost_price: float | None = 10.0,
    days_until_expiry: int = 120,
    discount_allowed: bool = True,
    speed: float | None = 0.2,
    history_days: int | None = 30,
) -> dict:
    return {
        "batch_id": batch_id,
        "item_id": item_id,
        "name": name,
        "supplier_id": supplier_id,
        "qty": qty,
        "cost_price": cost_price,
        "expiry_date": TODAY + timedelta(days=days_until_expiry),
        "discount_allowed": discount_allowed,
        "speed": speed,
        "history_days": history_days,
    }


def test_expiry_formula_and_expired_today():
    result = run(
        [
            _batch("B_EXP", days_until_expiry=-5),
            _batch("B_TODAY", days_until_expiry=0),
        ],
        SUPPLIER_RULES,
        TODAY,
    )
    assert result["decisions"] == []
    assert len(result["lost"]) == 2
    by_id = {b["batch_id"]: b for b in result["lost"]}
    assert by_id["B_EXP"]["din_baki"] == -5
    assert by_id["B_EXP"]["state"] == "Lost"
    assert by_id["B_EXP"]["reason_code"] == "EXPIRED"
    assert by_id["B_TODAY"]["din_baki"] == 0
    assert by_id["B_TODAY"]["state"] == "Lost"


def test_aci_90_vs_square_60_deadlines():
    # Expiry in 100 days: ACI return_din_baki = 10 (Act Today), Square = 40 (Watch)
    result = run(
        [
            _batch("B_ACI", supplier_id="ACI", days_until_expiry=100, speed=0.1),
            _batch("B_SQ", supplier_id="SQUARE", days_until_expiry=100, speed=0.1),
        ],
        SUPPLIER_RULES,
        TODAY,
    )
    by_id = {d["batch_id"]: d for d in result["decisions"]}
    assert by_id["B_ACI"]["return_deadline"] == TODAY + timedelta(days=10)
    assert by_id["B_ACI"]["return_din_baki"] == 10
    assert by_id["B_ACI"]["state"] == "Act Today"

    assert by_id["B_SQ"]["return_deadline"] == TODAY + timedelta(days=40)
    assert by_id["B_SQ"]["return_din_baki"] == 40
    assert by_id["B_SQ"]["state"] == "Watch"


def test_no_return_rule_and_unknown_supplier():
    result = run(
        [
            _batch("B_NR", supplier_id="NO_RETURN", days_until_expiry=45, discount_allowed=True),
            _batch("B_UNK", supplier_id="UNKNOWN_SUP", days_until_expiry=45, discount_allowed=False),
        ],
        SUPPLIER_RULES,
        TODAY,
    )
    assert len(result["decisions"]) == 1
    assert result["decisions"][0]["batch_id"] == "B_NR"
    assert result["decisions"][0]["return_deadline"] is None
    assert result["decisions"][0]["state"] == "Discount Only"
    assert [o["type"] for o in result["decisions"][0]["options"]] == ["Discount"]

    assert len(result["lost"]) == 1
    assert result["lost"][0]["batch_id"] == "B_UNK"
    assert [o["type"] for o in result["lost"][0]["options"]] == ["Nothing"]
    assert any("UNKNOWN_SUP" in w for w in result["warnings"])


def test_fast_mover_suppressed_even_near_expiry():
    # Expiry in 20 days, qty 40, speed 2.5/day -> projected_sold = 50 >= 40
    result = run(
        [_batch("B_FAST", days_until_expiry=20, qty=40, speed=2.5, history_days=30)],
        SUPPLIER_RULES,
        TODAY,
    )
    assert result["decisions"] == []
    assert result["lost"] == []
    assert result["safe_count"] == 1


def test_slow_mover_caught_at_six_months():
    # din_baki == 180, ACI return_din_baki == 90 (> 14), slow mover -> Watch
    result = run(
        [_batch("B_WATCH", supplier_id="ACI", days_until_expiry=180, qty=100, speed=0.1)],
        SUPPLIER_RULES,
        TODAY,
    )
    assert len(result["decisions"]) == 1
    d = result["decisions"][0]
    assert d["state"] == "Watch"
    assert d["flagged"] is True
    assert d["needs_decision_today"] is False

    # din_baki == 181 -> too early -> Safe
    far = run(
        [_batch("B_FAR", supplier_id="ACI", days_until_expiry=181, qty=100, speed=0.1)],
        SUPPLIER_RULES,
        TODAY,
    )
    assert far["decisions"] == []
    assert far["safe_count"] == 1


def test_act_today_boundary_at_14_days():
    # ACI cutoff=90 -> expiry in 104 days gives return_din_baki=14 (Act Today)
    # expiry in 105 days gives return_din_baki=15 (Watch)
    result = run(
        [
            _batch("B_14", supplier_id="ACI", days_until_expiry=104, speed=0.1),
            _batch("B_15", supplier_id="ACI", days_until_expiry=105, speed=0.1),
        ],
        SUPPLIER_RULES,
        TODAY,
    )
    by_id = {d["batch_id"]: d for d in result["decisions"]}
    assert by_id["B_14"]["state"] == "Act Today"
    assert by_id["B_14"]["needs_decision_today"] is True
    assert by_id["B_15"]["state"] == "Watch"
    assert by_id["B_15"]["needs_decision_today"] is False


def test_return_passed_discount_allowed_and_urgent_flag():
    # ACI cutoff=90, expiry in 30 days -> return_din_baki = -60 (passed)
    # expiry in 7 days -> needs_decision_today = True
    result = run(
        [
            _batch("B_DISC", supplier_id="ACI", days_until_expiry=30, discount_allowed=True),
            _batch("B_DISC_URG", supplier_id="ACI", days_until_expiry=7, discount_allowed=True),
        ],
        SUPPLIER_RULES,
        TODAY,
    )
    by_id = {d["batch_id"]: d for d in result["decisions"]}
    assert by_id["B_DISC"]["state"] == "Discount Only"
    assert by_id["B_DISC"]["needs_decision_today"] is False
    assert by_id["B_DISC_URG"]["state"] == "Discount Only"
    assert by_id["B_DISC_URG"]["needs_decision_today"] is True


def test_return_passed_no_discount_is_lost():
    result = run(
        [_batch("B_LOST", supplier_id="ACI", days_until_expiry=30, discount_allowed=False)],
        SUPPLIER_RULES,
        TODAY,
    )
    assert result["decisions"] == []
    assert len(result["lost"]) == 1
    assert result["lost"][0]["state"] == "Lost"
    assert result["lost"][0]["reason_code"] == "NO_ACTION_POSSIBLE"
    assert [o["type"] for o in result["lost"][0]["options"]] == ["Nothing"]


def test_no_history_conservative_rule():
    # High speed (10/day) would normally sell out, but history_days=5 < 14 -> low confidence, flagged
    result = run(
        [
            _batch("B_NO_HIST", supplier_id="ACI", days_until_expiry=100, qty=50, speed=10.0, history_days=5),
            _batch("B_NO_SPD", supplier_id="ACI", days_until_expiry=100, qty=50, speed=None, history_days=None),
        ],
        SUPPLIER_RULES,
        TODAY,
    )
    assert result["safe_count"] == 0
    assert len(result["decisions"]) == 2
    for d in result["decisions"]:
        assert d["will_sell_out"] is False
        assert d["confidence"] == "low"
        assert d["reason_code"] == "NO_HISTORY"


def test_speed_zero_and_missing_cost_price():
    result = run(
        [_batch("B_ZERO", supplier_id="ACI", days_until_expiry=100, qty=50, cost_price=None, speed=0.0)],
        SUPPLIER_RULES,
        TODAY,
    )
    assert len(result["decisions"]) == 1
    d = result["decisions"][0]
    assert math.isinf(d["days_to_sell_out"])
    assert d["will_sell_out"] is False
    assert d["value_at_risk"] is None
    assert d["priority_score"] is not None


def test_ranking_order_urgency_vs_value_and_needs_decision_today():
    # B_URGENT: Act Today (needs_decision_today=True), low value (100)
    # B_HIGH_VAL_WATCH: Watch (needs_decision_today=False), high value (10000)
    # B_LOW_VAL_WATCH: Watch (needs_decision_today=False), low value (100), further deadline
    result = run(
        [
            _batch("B_HIGH_VAL_WATCH", supplier_id="ACI", days_until_expiry=140, qty=100, cost_price=100.0, speed=0.1),
            _batch("B_LOW_VAL_WATCH", supplier_id="ACI", days_until_expiry=170, qty=10, cost_price=10.0, speed=0.1),
            _batch("B_URGENT", supplier_id="ACI", days_until_expiry=100, qty=10, cost_price=10.0, speed=0.1),
        ],
        SUPPLIER_RULES,
        TODAY,
    )
    ids = [d["batch_id"] for d in result["decisions"]]
    assert ids == ["B_URGENT", "B_HIGH_VAL_WATCH", "B_LOW_VAL_WATCH"]
    assert [d["rank"] for d in result["decisions"]] == [1, 2, 3]


def test_config_override_changes_result_and_invalid_config_fails_fast():
    # return_din_baki = 20 -> Watch under default (14), Act Today under act_today_days=21
    batch = _batch("B_CFG", supplier_id="ACI", days_until_expiry=110, speed=0.1)
    default_res = run([batch], SUPPLIER_RULES, TODAY)
    custom_res = run([batch], SUPPLIER_RULES, TODAY, config=EngineConfig(act_today_days=21))

    assert default_res["decisions"][0]["state"] == "Watch"
    assert custom_res["decisions"][0]["state"] == "Act Today"

    with pytest.raises(ValueError):
        EngineConfig(w_urgency=0.7, w_value=0.5)

    with pytest.raises(ValueError):
        EngineConfig(early_watch_days=10, act_today_days=14)


def test_exclude_batch_ids_and_zero_qty_skipped():
    result = run(
        [
            _batch("B_EXCL", supplier_id="ACI", days_until_expiry=100, speed=0.1),
            _batch("B_ZERO_QTY", qty=0, days_until_expiry=100),
            _batch("B_KEEP", supplier_id="ACI", days_until_expiry=100, speed=0.1),
        ],
        SUPPLIER_RULES,
        TODAY,
        exclude_batch_ids={"B_EXCL"},
    )
    assert [d["batch_id"] for d in result["decisions"]] == ["B_KEEP"]
