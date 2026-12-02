"""Main entry point for Module B: Decision Engine."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from datetime import date
from typing import Any

from .calculations import (
    compute_din_baki,
    compute_return_window,
    compute_sell_out,
    compute_value_at_risk,
)
from .classifier import classify_batch
from .config import EngineConfig, load_config
from .options import build_options
from .ranking import rank_flagged_batches


def _parse_date(value: date | str, field_name: str) -> date:
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        return date.fromisoformat(value)
    raise TypeError(f"{field_name} must be a date or ISO string, got {type(value).__name__}")


def _get_field(batch: Any, key: str, default: Any = None, alt_key: str | None = None) -> Any:
    if isinstance(batch, Mapping):
        if key in batch:
            return batch[key]
        if alt_key and alt_key in batch:
            return batch[alt_key]
        return default
    if hasattr(batch, key):
        return getattr(batch, key)
    if alt_key and hasattr(batch, alt_key):
        return getattr(batch, alt_key)
    return default


def run(
    batches: Iterable[Any],
    supplier_rules: Mapping[str, int | None],
    today: date | str,
    config: EngineConfig | Mapping[str, Any] | None = None,
    exclude_batch_ids: Iterable[str] | None = None,
) -> dict[str, Any]:
    """Evaluate all batches and return ranked decisions, lost items, safe count, and warnings."""
    resolved_config = load_config(config)
    today_date = _parse_date(today, "today")
    excluded = set(exclude_batch_ids) if exclude_batch_ids is not None else set()

    flagged_items: list[dict[str, Any]] = []
    lost_items: list[dict[str, Any]] = []
    safe_count = 0
    warnings: list[str] = []

    for index, batch in enumerate(batches):
        batch_id = str(_get_field(batch, "batch_id", f"row_{index}", "batchId"))

        if batch_id in excluded:
            continue

        try:
            qty = int(_get_field(batch, "qty", alt_key="quantity"))
        except (TypeError, ValueError):
            warnings.append(f"Batch {batch_id}: invalid qty; skipped.")
            continue

        if qty <= 0:
            if qty < 0:
                warnings.append(f"Batch {batch_id}: negative qty ({qty}); skipped.")
            continue

        try:
            expiry_date = _parse_date(
                _get_field(batch, "expiry_date", alt_key="expiryDate"),
                "expiry_date",
            )
        except (TypeError, ValueError) as exc:
            warnings.append(f"Batch {batch_id}: invalid expiry_date ({exc}); skipped.")
            continue

        item_id = str(_get_field(batch, "item_id", "", "productId"))
        name = str(_get_field(batch, "name", "", "productName"))
        supplier_id = str(_get_field(batch, "supplier_id", "", "supplierId"))
        discount_allowed = bool(
            _get_field(batch, "discount_allowed", False, "discountAllowed")
        )

        raw_cost = _get_field(batch, "cost_price", None, "costPrice")
        cost_price: float | None = None
        if raw_cost is not None:
            try:
                cost_val = float(raw_cost)
                if cost_val < 0:
                    warnings.append(
                        f"Batch {batch_id}: negative cost_price ({cost_val}); treated as missing."
                    )
                else:
                    cost_price = cost_val
            except (TypeError, ValueError):
                warnings.append(
                    f"Batch {batch_id}: invalid cost_price ({raw_cost!r}); treated as missing."
                )

        raw_speed = _get_field(batch, "speed", None, "salesSpeed")
        speed: float | None = None
        if raw_speed is not None:
            try:
                speed_val = float(raw_speed)
                if speed_val < 0:
                    warnings.append(
                        f"Batch {batch_id}: negative speed ({speed_val}); treated as 0."
                    )
                    speed = 0.0
                else:
                    speed = speed_val
            except (TypeError, ValueError):
                warnings.append(
                    f"Batch {batch_id}: invalid speed ({raw_speed!r}); treated as missing."
                )

        raw_history = _get_field(batch, "history_days", None)
        history_days: int | None = None
        if raw_history is not None:
            try:
                history_val = int(raw_history)
                if history_val < 0:
                    warnings.append(
                        f"Batch {batch_id}: negative history_days ({history_val}); treated as 0."
                    )
                    history_days = 0
                else:
                    history_days = history_val
            except (TypeError, ValueError):
                warnings.append(
                    f"Batch {batch_id}: invalid history_days ({raw_history!r}); treated as missing."
                )

        if supplier_id not in supplier_rules:
            warnings.append(
                f"Batch {batch_id}: unknown supplier '{supplier_id}'; treated as no return rule."
            )
            return_cutoff_days: int | None = None
        else:
            return_cutoff_days = supplier_rules[supplier_id]

        din_baki = compute_din_baki(expiry_date, today_date)
        return_deadline, return_din_baki = compute_return_window(
            expiry_date, today_date, return_cutoff_days
        )
        days_to_sell_out, will_sell_out, confidence = compute_sell_out(
            qty=qty,
            din_baki=din_baki,
            speed=speed,
            history_days=history_days,
            sell_out_buffer=resolved_config.sell_out_buffer,
            min_history_days=resolved_config.min_history_days,
        )
        value_at_risk = compute_value_at_risk(qty, cost_price)
        classification = classify_batch(
            din_baki=din_baki,
            return_din_baki=return_din_baki,
            will_sell_out=will_sell_out,
            discount_allowed=discount_allowed,
            confidence=confidence,
            config=resolved_config,
        )
        options = build_options(
            din_baki=din_baki,
            expiry_date=expiry_date,
            return_deadline=return_deadline,
            return_din_baki=return_din_baki,
            discount_allowed=discount_allowed,
        )

        record: dict[str, Any] = {
            "batch_id": batch_id,
            "item_id": item_id,
            "name": name,
            "qty": qty,
            "expiry_date": expiry_date,
            "din_baki": din_baki,
            "return_deadline": return_deadline,
            "return_din_baki": return_din_baki,
            "speed": speed,
            "days_to_sell_out": days_to_sell_out,
            "will_sell_out": will_sell_out,
            "state": classification.state,
            "flagged": classification.flagged,
            "needs_decision_today": classification.needs_decision_today,
            "reason_code": classification.reason_code,
            "reason_text": classification.reason_text,
            "options": options,
            "value_at_risk": value_at_risk,
            "priority_score": None,
            "rank": None,
            "confidence": confidence,
        }

        if classification.state == "Safe":
            safe_count += 1
        elif classification.state == "Lost":
            lost_items.append(record)
        else:
            flagged_items.append(record)

    ranked_decisions = rank_flagged_batches(flagged_items, resolved_config)

    return {
        "decisions": ranked_decisions,
        "lost": lost_items,
        "safe_count": safe_count,
        "generated_for": today_date,
        "warnings": warnings,
    }
