"""Deterministic state classification for inventory batches (FR13, FR14, FR15, FR19)."""

from __future__ import annotations

from dataclasses import dataclass

from .config import EngineConfig


@dataclass(frozen=True)
class ClassificationResult:
    """Result of classifying a single batch."""

    state: str
    flagged: bool
    needs_decision_today: bool
    reason_code: str
    reason_text: str


def classify_batch(
    din_baki: int,
    return_din_baki: int | None,
    will_sell_out: bool,
    discount_allowed: bool,
    confidence: str,
    config: EngineConfig,
) -> ClassificationResult:
    """Classify a batch into Safe, Watch, Act Today, Discount Only, or Lost (FR13-FR15, FR19)."""
    # Step 2 (Step 1 qty <= 0 is skipped before classification)
    if din_baki <= 0:
        return ClassificationResult(
            state="Lost",
            flagged=False,
            needs_decision_today=False,
            reason_code="EXPIRED",
            reason_text="Batch has already expired with stock remaining.",
        )

    # Step 3: Fast-mover suppression (FR14; only when history is sufficient)
    if will_sell_out:
        return ClassificationResult(
            state="Safe",
            flagged=False,
            needs_decision_today=False,
            reason_code="FAST_MOVER",
            reason_text="Current sales speed will clear this batch before expiry.",
        )

    low_history = confidence == "low"

    # Step 4: Return still possible (FR11, FR15)
    if return_din_baki is not None and return_din_baki >= 0:
        if return_din_baki <= config.act_today_days:
            return ClassificationResult(
                state="Act Today",
                flagged=True,
                needs_decision_today=True,
                reason_code="NO_HISTORY" if low_history else "RETURN_CLOSING",
                reason_text=(
                    "Not enough sales history; supplier return window closes soon."
                    if low_history
                    else f"Supplier return window closes in {return_din_baki} day(s)."
                ),
            )
        if din_baki <= config.early_watch_days:
            return ClassificationResult(
                state="Watch",
                flagged=True,
                needs_decision_today=False,
                reason_code="NO_HISTORY" if low_history else "SLOW_MOVER",
                reason_text=(
                    "Not enough sales history to confirm sell-out before expiry."
                    if low_history
                    else "Ei speed-e bikri hole expiry-r age sesh hobe na."
                ),
            )
        return ClassificationResult(
            state="Safe",
            flagged=False,
            needs_decision_today=False,
            reason_code="NOT_AT_RISK_YET",
            reason_text="Expiry and return deadline are still far away.",
        )

    # Step 5: Return window passed or no return rule
    if discount_allowed:
        urgent = din_baki <= config.discount_urgent_days
        return ClassificationResult(
            state="Discount Only",
            flagged=True,
            needs_decision_today=urgent,
            reason_code="NO_HISTORY" if low_history else "RETURN_PASSED_DISCOUNT_OK",
            reason_text=(
                "Not enough sales history; return unavailable, discount is the only option."
                if low_history
                else "Return window unavailable; discount before expiry."
            ),
        )

    return ClassificationResult(
        state="Lost",
        flagged=False,
        needs_decision_today=False,
        reason_code="NO_ACTION_POSSIBLE",
        reason_text="Return window unavailable and discounting is not allowed.",
    )
