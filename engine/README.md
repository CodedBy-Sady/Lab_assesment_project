# Module B: Decision Engine

Pure-Python (3.11+, stdlib only) decision engine for **Pharmacy Shelf**.

## Architecture

- `engine/config.py` — `EngineConfig`, `validate_config`, `load_config`
- `engine/calculations.py` — `din_baki`, return deadline, sell-out prediction, `value_at_risk`
- `engine/classifier.py` — deterministic state classification (`Safe`, `Watch`, `Act Today`, `Discount Only`, `Lost`)
- `engine/options.py` — `Return`, `Discount`, and `Nothing` option builder
- `engine/ranking.py` — urgency + value priority scoring and sorting
- `engine/engine.py` — `run(batches, supplier_rules, today, config=None, exclude_batch_ids=None)`

## Output Contract (to Member 3)

`run(...)` returns:

```json
{
  "decisions": [ /* ranked flagged batches */ ],
  "lost": [ /* unranked Lost batches */ ],
  "safe_count": 2,
  "generated_for": "2026-12-02",
  "warnings": [ /* per-row data warnings */ ]
}
```

### Example per State

#### 1. `Act Today`
```json
{
  "batch_id": "B001",
  "item_id": "MED-01",
  "name": "Napa Extra 500mg",
  "qty": 120,
  "expiry_date": "2027-03-07",
  "din_baki": 95,
  "return_deadline": "2026-12-07",
  "return_din_baki": 5,
  "speed": 0.4,
  "days_to_sell_out": 300.0,
  "will_sell_out": false,
  "state": "Act Today",
  "flagged": true,
  "needs_decision_today": true,
  "reason_code": "RETURN_CLOSING",
  "reason_text": "Supplier return window closes in 5 day(s).",
  "options": [
    { "type": "Return", "available": true, "deadline": "2026-12-07", "note": "Return to supplier within 5 day(s)." },
    { "type": "Discount", "available": true, "deadline": "2027-03-07", "note": "Discount stock before expiry in 95 day(s)." }
  ],
  "value_at_risk": 540.0,
  "priority_score": 61.93,
  "rank": 1,
  "confidence": "normal"
}
```

#### 2. `Discount Only`
```json
{
  "batch_id": "B006",
  "item_id": "MED-06",
  "name": "Orsaline-N",
  "qty": 80,
  "expiry_date": "2026-12-07",
  "din_baki": 5,
  "return_deadline": null,
  "return_din_baki": null,
  "speed": 1.0,
  "days_to_sell_out": 80.0,
  "will_sell_out": false,
  "state": "Discount Only",
  "flagged": true,
  "needs_decision_today": true,
  "reason_code": "RETURN_PASSED_DISCOUNT_OK",
  "reason_text": "Return window unavailable; discount before expiry.",
  "options": [
    { "type": "Discount", "available": true, "deadline": "2026-12-07", "note": "Discount stock before expiry in 5 day(s)." }
  ],
  "value_at_risk": 400.0,
  "priority_score": 60.99,
  "rank": 2,
  "confidence": "normal"
}
```

#### 3. `Watch`
```json
{
  "batch_id": "B004",
  "item_id": "MED-04",
  "name": "Sergel 20mg",
  "qty": 300,
  "expiry_date": "2027-05-01",
  "din_baki": 150,
  "return_deadline": "2027-01-31",
  "return_din_baki": 60,
  "speed": 0.8,
  "days_to_sell_out": 375.0,
  "will_sell_out": false,
  "state": "Watch",
  "flagged": true,
  "needs_decision_today": false,
  "reason_code": "SLOW_MOVER",
  "reason_text": "Ei speed-e bikri hole expiry-r age sesh hobe na.",
  "options": [
    { "type": "Return", "available": true, "deadline": "2027-01-31", "note": "Return to supplier within 60 day(s)." },
    { "type": "Discount", "available": true, "deadline": "2027-05-01", "note": "Discount stock before expiry in 150 day(s)." }
  ],
  "value_at_risk": 2100.0,
  "priority_score": 80.0,
  "rank": 4,
  "confidence": "normal"
}
```

#### 4. `Lost`
```json
{
  "batch_id": "B010",
  "item_id": "MED-10",
  "name": "Histacin 4mg",
  "qty": 25,
  "expiry_date": "2026-11-29",
  "din_baki": -3,
  "return_deadline": "2026-08-31",
  "return_din_baki": -91,
  "speed": 0.2,
  "days_to_sell_out": 125.0,
  "will_sell_out": false,
  "state": "Lost",
  "flagged": false,
  "needs_decision_today": false,
  "reason_code": "EXPIRED",
  "reason_text": "Batch has already expired with stock remaining.",
  "options": [
    { "type": "Nothing", "available": true, "deadline": null, "note": "No return or discount option available." }
  ],
  "value_at_risk": 37.5,
  "priority_score": null,
  "rank": null,
  "confidence": "normal"
}
```

#### 5. `Safe` (Counted in `safe_count`, not in `decisions` or `lost`)
```json
{
  "batch_id": "B008",
  "item_id": "MED-08",
  "name": "Monas 10mg",
  "qty": 50,
  "expiry_date": "2026-12-27",
  "din_baki": 25,
  "return_deadline": "2026-09-28",
  "return_din_baki": -65,
  "speed": 3.0,
  "days_to_sell_out": 16.67,
  "will_sell_out": true,
  "state": "Safe",
  "flagged": false,
  "needs_decision_today": false,
  "reason_code": "FAST_MOVER",
  "reason_text": "Current sales speed will clear this batch before expiry.",
  "options": [
    { "type": "Discount", "available": true, "deadline": "2026-12-27", "note": "Discount stock before expiry in 25 day(s)." }
  ],
  "value_at_risk": 750.0,
  "priority_score": null,
  "rank": null,
  "confidence": "normal"
}
```
