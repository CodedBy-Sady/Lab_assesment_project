"""Pure date, sell-out, and value-at-risk calculations (FR10, FR11, FR12, FR17, FR19)."""

from __future__ import annotations

import math
from datetime import date, timedelta


def compute_din_baki(expiry_date: date, today: date) -> int:
    """Return days remaining until expiry (negative means already expired) (FR10)."""
    return (expiry_date - today).days


def compute_return_window(
    expiry_date: date,
    today: date,
    return_cutoff_days: int | None,
) -> tuple[date | None, int | None]:
    """Return (return_deadline, return_din_baki), or (None, None) if no return rule (FR11)."""
    if return_cutoff_days is None:
        return None, None
    return_deadline = expiry_date - timedelta(days=return_cutoff_days)
    return_din_baki = (return_deadline - today).days
    return return_deadline, return_din_baki


def has_sufficient_history(
    speed: float | None,
    history_days: int | None,
    min_history_days: int,
) -> bool:
    """Return True only when sales speed is backed by enough history days (FR19)."""
    if speed is None or history_days is None:
        return False
    return history_days >= min_history_days


def compute_sell_out(
    qty: int,
    din_baki: int,
    speed: float | None,
    history_days: int | None,
    sell_out_buffer: float,
    min_history_days: int,
) -> tuple[float | None, bool, str]:
    """Compute (days_to_sell_out, will_sell_out, confidence) (FR12, FR19)."""
    sufficient = has_sufficient_history(speed, history_days, min_history_days)
    if not sufficient:
        days_to_sell_out: float | None = None
        if speed is not None:
            days_to_sell_out = math.inf if speed == 0 else qty / speed
        return days_to_sell_out, False, "low"

    assert speed is not None
    days_to_sell_out = math.inf if speed == 0 else qty / speed
    projected_sold = speed * din_baki
    will_sell_out = projected_sold >= (qty * sell_out_buffer)
    return days_to_sell_out, will_sell_out, "normal"


def compute_value_at_risk(qty: int, cost_price: float | None) -> float | None:
    """Compute qty * cost_price, or None if cost_price is missing (FR17)."""
    if cost_price is None:
        return None
    return round(qty * cost_price, 2)
