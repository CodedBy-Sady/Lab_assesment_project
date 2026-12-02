"""Configuration model and validation for the Pharmacy Shelf decision engine (FR20)."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class EngineConfig:
    """Thresholds and weights controlling the decision engine (FR20)."""

    act_today_days: int = 14
    early_watch_days: int = 180
    discount_urgent_days: int = 7
    sell_out_buffer: float = 1.0
    min_history_days: int = 14
    w_urgency: float = 0.6
    w_value: float = 0.4

    def __post_init__(self) -> None:
        validate_config(self)


def validate_config(config: EngineConfig) -> None:
    """Validate EngineConfig values and fail fast with a clear ValueError (Section 5)."""
    if config.act_today_days < 0:
        raise ValueError(
            f"act_today_days must be >= 0, got {config.act_today_days}"
        )
    if config.early_watch_days <= 0:
        raise ValueError(
            f"early_watch_days must be > 0, got {config.early_watch_days}"
        )
    if config.early_watch_days < config.act_today_days:
        raise ValueError(
            f"early_watch_days ({config.early_watch_days}) must be >= "
            f"act_today_days ({config.act_today_days})"
        )
    if config.discount_urgent_days < 0:
        raise ValueError(
            f"discount_urgent_days must be >= 0, got {config.discount_urgent_days}"
        )
    if config.sell_out_buffer <= 0:
        raise ValueError(
            f"sell_out_buffer must be > 0, got {config.sell_out_buffer}"
        )
    if config.min_history_days < 0:
        raise ValueError(
            f"min_history_days must be >= 0, got {config.min_history_days}"
        )
    if config.w_urgency < 0 or config.w_value < 0:
        raise ValueError(
            f"Weights must be non-negative, got w_urgency={config.w_urgency}, w_value={config.w_value}"
        )
    if not math.isclose(config.w_urgency + config.w_value, 1.0, rel_tol=1e-6, abs_tol=1e-6):
        raise ValueError(
            f"w_urgency + w_value must equal 1.0, got {config.w_urgency + config.w_value}"
        )


def load_config(raw: EngineConfig | Mapping[str, Any] | None = None) -> EngineConfig:
    """Build and validate an EngineConfig from defaults, a dict, or an existing instance."""
    if raw is None:
        return EngineConfig()
    if isinstance(raw, EngineConfig):
        validate_config(raw)
        return raw
    if isinstance(raw, Mapping):
        known_fields = {
            "act_today_days",
            "early_watch_days",
            "discount_urgent_days",
            "sell_out_buffer",
            "min_history_days",
            "w_urgency",
            "w_value",
        }
        unknown = set(raw.keys()) - known_fields
        if unknown:
            raise ValueError(f"Unknown config keys: {sorted(unknown)}")
        return EngineConfig(**raw)
    raise TypeError(f"Expected EngineConfig, Mapping, or None; got {type(raw).__name__}")
