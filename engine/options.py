"""Action option builder for each batch (FR16)."""

from __future__ import annotations

from datetime import date
from typing import TypedDict


class BatchOption(TypedDict):
    """Single actionable option for a batch (FR16)."""

    type: str
    available: bool
    deadline: date | None
    note: str


def build_options(
    din_baki: int,
    expiry_date: date,
    return_deadline: date | None,
    return_din_baki: int | None,
    discount_allowed: bool,
) -> list[BatchOption]:
    """Build Return, Discount, or Nothing options per FR16."""
    options: list[BatchOption] = []

    return_available = return_din_baki is not None and return_din_baki >= 0
    if return_available:
        options.append(
            BatchOption(
                type="Return",
                available=True,
                deadline=return_deadline,
                note=f"Return to supplier within {return_din_baki} day(s).",
            )
        )

    discount_available = bool(discount_allowed and din_baki > 0)
    if discount_available:
        options.append(
            BatchOption(
                type="Discount",
                available=True,
                deadline=expiry_date,
                note=f"Discount stock before expiry in {din_baki} day(s).",
            )
        )

    if not options:
        options.append(
            BatchOption(
                type="Nothing",
                available=True,
                deadline=None,
                note="No return or discount option available.",
            )
        )

    return options
