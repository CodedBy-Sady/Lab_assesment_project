"""Runnable demo of Module B: Decision Engine on 12+ sample pharmacy batches."""

from __future__ import annotations

import json
import math
from datetime import date, timedelta
from typing import Any

from engine import run


def _json_default(obj: Any) -> Any:
    if isinstance(obj, date):
        return obj.isoformat()
    raise TypeError(f"Object of type {type(obj).__name__} is not JSON serializable")


def _sanitize_for_json(value: Any) -> Any:
    if isinstance(value, float) and math.isinf(value):
        return "Infinity"
    if isinstance(value, dict):
        return {k: _sanitize_for_json(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_sanitize_for_json(v) for v in value]
    return value


def main() -> None:
    today = date(2026, 12, 2)
    supplier_rules = {
        "ACI": 90,
        "SQUARE": 60,
        "BEXIMCO": 45,
        "LOCAL": None,
    }

    batches = [
        # 1. Act Today (ACI cutoff 90, expiry 95 -> return_din_baki = 5)
        {
            "batch_id": "B001",
            "item_id": "MED-01",
            "name": "Napa Extra 500mg",
            "supplier_id": "ACI",
            "qty": 120,
            "cost_price": 4.5,
            "expiry_date": today + timedelta(days=95),
            "discount_allowed": True,
            "speed": 0.4,
            "history_days": 45,
        },
        # 2. Act Today (Square cutoff 60, expiry 74 -> return_din_baki = 14)
        {
            "batch_id": "B002",
            "item_id": "MED-02",
            "name": "Seclo 20mg",
            "supplier_id": "SQUARE",
            "qty": 200,
            "cost_price": 6.0,
            "expiry_date": today + timedelta(days=74),
            "discount_allowed": False,
            "speed": 0.5,
            "history_days": 60,
        },
        # 3. Act Today with NO_HISTORY (conservative rule)
        {
            "batch_id": "B003",
            "item_id": "MED-03",
            "name": "Azithro 500mg",
            "supplier_id": "BEXIMCO",
            "qty": 40,
            "cost_price": 25.0,
            "expiry_date": today + timedelta(days=52),
            "discount_allowed": True,
            "speed": 5.0,
            "history_days": 6,
        },
        # 4. Watch (ACI cutoff 90, expiry 150 -> return_din_baki = 60, slow mover)
        {
            "batch_id": "B004",
            "item_id": "MED-04",
            "name": "Sergel 20mg",
            "supplier_id": "ACI",
            "qty": 300,
            "cost_price": 7.0,
            "expiry_date": today + timedelta(days=150),
            "discount_allowed": True,
            "speed": 0.8,
            "history_days": 90,
        },
        # 5. Watch with speed=0 and missing cost_price
        {
            "batch_id": "B005",
            "item_id": "MED-05",
            "name": "Vitamin D3 Drop",
            "supplier_id": "SQUARE",
            "qty": 15,
            "cost_price": None,
            "expiry_date": today + timedelta(days=120),
            "discount_allowed": False,
            "speed": 0.0,
            "history_days": 30,
        },
        # 6. Discount Only - urgent (din_baki = 5 <= 7)
        {
            "batch_id": "B006",
            "item_id": "MED-06",
            "name": "Orsaline-N",
            "supplier_id": "LOCAL",
            "qty": 80,
            "cost_price": 5.0,
            "expiry_date": today + timedelta(days=5),
            "discount_allowed": True,
            "speed": 1.0,
            "history_days": 30,
        },
        # 7. Discount Only - non-urgent (return window passed, expiry in 35 days)
        {
            "batch_id": "B007",
            "item_id": "MED-07",
            "name": "Fexo 120mg",
            "supplier_id": "SQUARE",
            "qty": 60,
            "cost_price": 8.0,
            "expiry_date": today + timedelta(days=35),
            "discount_allowed": True,
            "speed": 0.5,
            "history_days": 40,
        },
        # 8. Safe - fast mover suppressed near expiry
        {
            "batch_id": "B008",
            "item_id": "MED-08",
            "name": "Monas 10mg",
            "supplier_id": "ACI",
            "qty": 50,
            "cost_price": 15.0,
            "expiry_date": today + timedelta(days=25),
            "discount_allowed": True,
            "speed": 3.0,
            "history_days": 60,
        },
        # 9. Safe - too early (expiry > 180 days, return still open)
        {
            "batch_id": "B009",
            "item_id": "MED-09",
            "name": "Ceevit 250mg",
            "supplier_id": "SQUARE",
            "qty": 500,
            "cost_price": 2.0,
            "expiry_date": today + timedelta(days=240),
            "discount_allowed": True,
            "speed": 0.5,
            "history_days": 30,
        },
        # 10. Lost - already expired
        {
            "batch_id": "B010",
            "item_id": "MED-10",
            "name": "Histacin 4mg",
            "supplier_id": "ACI",
            "qty": 25,
            "cost_price": 1.5,
            "expiry_date": today - timedelta(days=3),
            "discount_allowed": False,
            "speed": 0.2,
            "history_days": 30,
        },
        # 11. Lost - return passed and discount not allowed
        {
            "batch_id": "B011",
            "item_id": "MED-11",
            "name": "Insulin Pen",
            "supplier_id": "BEXIMCO",
            "qty": 10,
            "cost_price": 450.0,
            "expiry_date": today + timedelta(days=20),
            "discount_allowed": False,
            "speed": 0.1,
            "history_days": 30,
        },
        # 12. Unknown supplier (treated as no return rule + warning)
        {
            "batch_id": "B012",
            "item_id": "MED-12",
            "name": "Zinc Syrup",
            "supplier_id": "NEW_SUP",
            "qty": 30,
            "cost_price": 35.0,
            "expiry_date": today + timedelta(days=40),
            "discount_allowed": True,
            "speed": None,
            "history_days": None,
        },
    ]

    output = run(batches, supplier_rules, today)
    print(json.dumps(_sanitize_for_json(output), indent=2, default=_json_default))


if __name__ == "__main__":
    main()
