"""Shared decimal money utilities for UNNATI engines (INR strings & paise)."""

from __future__ import annotations

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Union

MoneyInput = Union[int, float, str, Decimal]

TWO_PLACES = Decimal("0.01")
HUNDRED = Decimal("100")


def to_decimal(value: MoneyInput, *, field_name: str = "amount") -> Decimal:
    """Convert numeric or string input to Decimal safely (rejects booleans/NaN)."""
    if isinstance(value, bool):
        raise ValueError(f"{field_name} cannot be a boolean.")
    try:
        dec = Decimal(str(value).strip()) if isinstance(value, str) else Decimal(str(value))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid decimal value for {field_name}: {value!r}") from exc
    if not dec.is_finite():
        raise ValueError(f"{field_name} must be finite, got {value!r}.")
    return dec


def round_money(value: MoneyInput, *, field_name: str = "amount") -> Decimal:
    """Round a monetary value to 2 decimal places using ROUND_HALF_UP."""
    dec = to_decimal(value, field_name=field_name)
    return dec.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def format_inr(value: MoneyInput, *, field_name: str = "amount") -> str:
    """Format a monetary value as a standard 2-decimal INR string (e.g. '17000.00')."""
    rounded = round_money(value, field_name=field_name)
    if rounded == Decimal("-0.00"):
        rounded = Decimal("0.00")
    return f"{rounded:.2f}"


def to_paise(value: MoneyInput, *, field_name: str = "amount") -> int:
    """Convert an INR amount to integer paise."""
    return int((round_money(value, field_name=field_name) * HUNDRED).to_integral_value(rounding=ROUND_HALF_UP))


def from_paise(paise: int) -> str:
    """Convert integer paise to a formatted INR string."""
    if isinstance(paise, bool) or not isinstance(paise, int):
        raise ValueError("paise must be an integer.")
    return format_inr(Decimal(paise) / HUNDRED)
