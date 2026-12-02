"""Urgency + value priority scoring and ranking for flagged batches (FR18)."""

from __future__ import annotations

import math
from datetime import date
from typing import Any

from .config import EngineConfig

_LOG_SPREAD_THRESHOLD = 100.0


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def compute_urgency_score(days_to_deadline: int, early_watch_days: int) -> float:
    """Return 0-100 urgency score where fewer days to deadline means higher urgency (FR18)."""
    ratio = _clamp(days_to_deadline / early_watch_days, 0.0, 1.0)
    return 100.0 * (1.0 - ratio)


def compute_value_score(
    value_at_risk: float | None,
    max_value: float,
    use_log: bool,
) -> float:
    """Return 0-100 value score scaled against max_value, using log scaling for huge spreads (FR18)."""
    if value_at_risk is None or value_at_risk <= 0 or max_value <= 0:
        return 0.0
    if use_log:
        return 100.0 * (math.log1p(value_at_risk) / math.log1p(max_value))
    return 100.0 * (value_at_risk / max_value)


def _effective_deadline_days(item: dict[str, Any]) -> int:
    return_din_baki = item["return_din_baki"]
    if return_din_baki is not None and return_din_baki >= 0:
        return int(return_din_baki)
    return int(item["din_baki"])


def _effective_deadline_date(item: dict[str, Any]) -> date:
    return_din_baki = item["return_din_baki"]
    if (
        return_din_baki is not None
        and return_din_baki >= 0
        and item["return_deadline"] is not None
    ):
        return item["return_deadline"]
    return item["expiry_date"]


def rank_flagged_batches(
    flagged_items: list[dict[str, Any]],
    config: EngineConfig,
) -> list[dict[str, Any]]:
    """Score, sort, and assign 1-based rank to flagged batches (FR18)."""
    if not flagged_items:
        return []

    positive_values = [
        float(item["value_at_risk"])
        for item in flagged_items
        if item["value_at_risk"] is not None and item["value_at_risk"] > 0
    ]
    max_value = max(positive_values, default=0.0)
    min_positive = min(positive_values, default=0.0)
    use_log = (
        min_positive > 0.0 and (max_value / min_positive) > _LOG_SPREAD_THRESHOLD
    )

    scored: list[dict[str, Any]] = []
    for item in flagged_items:
        days_to_deadline = _effective_deadline_days(item)
        u_score = compute_urgency_score(days_to_deadline, config.early_watch_days)
        v_score = compute_value_score(item["value_at_risk"], max_value, use_log)
        priority_score = round(
            config.w_urgency * u_score + config.w_value * v_score, 2
        )
        updated = dict(item)
        updated["priority_score"] = priority_score
        scored.append(updated)

    scored.sort(
        key=lambda x: (
            not x["needs_decision_today"],
            -x["priority_score"],
            _effective_deadline_date(x),
            -(x["value_at_risk"] if x["value_at_risk"] is not None else -1.0),
            str(x["batch_id"]),
        )
    )

    for idx, item in enumerate(scored, start=1):
        item["rank"] = idx

    return scored
