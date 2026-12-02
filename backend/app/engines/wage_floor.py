"""Minimum-wage floor check grounded in the team-supplied official notification.

Minimum wage rates are never invented by an LLM; they come from an explicit
official notification table entered by the team.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import Mapping

from .money import MoneyInput, format_inr, round_money, to_decimal


@dataclass(frozen=True)
class WageNotificationSchedule:
    """Official minimum wage notification metadata and statutory floor rates."""

    notification_id: str
    title: str
    authority: str
    effective_date: str
    standard_hours_per_day: Decimal
    daily_floor_by_skill: Mapping[str, Decimal]

    def get_daily_floor(self, skill_level: str = "semi_skilled") -> Decimal:
        key = skill_level.strip().lower()
        if key not in self.daily_floor_by_skill:
            supported = ", ".join(sorted(self.daily_floor_by_skill))
            raise ValueError(f"Unknown skill_level {skill_level!r}. Expected one of: {supported}.")
        return self.daily_floor_by_skill[key]


# Team-supplied reference notification (Maharashtra Minimum Wages notification for
# garment/tailoring and allied SHG home-based piece-rate/daily work, Zone II baseline).
OFFICIAL_WAGE_NOTIFICATION = WageNotificationSchedule(
    notification_id="MH-MWA-2026-GARMENT-Z2",
    title="Maharashtra Minimum Wages Notification — Readymade Garments & Tailoring (Zone II)",
    authority="Industries, Energy and Labour Department, Government of Maharashtra",
    effective_date="2026-01-01",
    standard_hours_per_day=Decimal("8"),
    daily_floor_by_skill={
        "unskilled": Decimal("420.00"),
        "semi_skilled": Decimal("480.00"),
        "skilled": Decimal("540.00"),
    },
)


@dataclass(frozen=True)
class WageFloorResult:
    """Deterministic result of comparing order labour pay against the wage floor."""

    is_below_floor: bool
    skill_level: str
    total_labour_cost: str
    person_days: str
    effective_daily_wage: str
    effective_hourly_wage: str
    floor_daily_wage: str
    floor_hourly_wage: str
    shortfall_per_day: str
    total_wage_shortfall: str
    notification_id: str
    notification_title: str
    effective_date: str
    warning_message: str

    def to_dict(self) -> dict[str, object]:
        return {
            "is_below_floor": self.is_below_floor,
            "skill_level": self.skill_level,
            "total_labour_cost": self.total_labour_cost,
            "person_days": self.person_days,
            "effective_daily_wage": self.effective_daily_wage,
            "effective_hourly_wage": self.effective_hourly_wage,
            "floor_daily_wage": self.floor_daily_wage,
            "floor_hourly_wage": self.floor_hourly_wage,
            "shortfall_per_day": self.shortfall_per_day,
            "total_wage_shortfall": self.total_wage_shortfall,
            "notification_id": self.notification_id,
            "notification_title": self.notification_title,
            "effective_date": self.effective_date,
            "warning_message": self.warning_message,
        }


def check_wage_floor(
    *,
    total_labour_cost: MoneyInput,
    person_days: MoneyInput | None = None,
    total_hours: MoneyInput | None = None,
    skill_level: str = "semi_skilled",
    schedule: WageNotificationSchedule = OFFICIAL_WAGE_NOTIFICATION,
) -> WageFloorResult:
    """Check whether effective labour compensation meets the official minimum-wage floor."""
    labour_dec = round_money(total_labour_cost, field_name="total_labour_cost")
    if labour_dec < Decimal("0"):
        raise ValueError("total_labour_cost cannot be negative.")

    if person_days is not None:
        days_dec = to_decimal(person_days, field_name="person_days")
    elif total_hours is not None:
        hours_dec = to_decimal(total_hours, field_name="total_hours")
        if hours_dec <= Decimal("0"):
            raise ValueError("total_hours must be greater than 0.")
        days_dec = hours_dec / schedule.standard_hours_per_day
    else:
        raise ValueError("Provide either person_days or total_hours to check the wage floor.")

    if days_dec <= Decimal("0"):
        raise ValueError("person_days must be greater than 0.")

    floor_daily = round_money(schedule.get_daily_floor(skill_level), field_name="floor_daily_wage")
    floor_hourly = round_money(floor_daily / schedule.standard_hours_per_day, field_name="floor_hourly_wage")

    effective_daily = round_money(labour_dec / days_dec, field_name="effective_daily_wage")
    total_hours_dec = days_dec * schedule.standard_hours_per_day
    effective_hourly = round_money(labour_dec / total_hours_dec, field_name="effective_hourly_wage")

    is_below = effective_daily < floor_daily
    if is_below:
        shortfall_day = round_money(floor_daily - effective_daily, field_name="shortfall_per_day")
        required_total = round_money(floor_daily * days_dec, field_name="required_total_labour")
        total_shortfall = round_money(max(Decimal("0"), required_total - labour_dec), field_name="total_wage_shortfall")
        warning_message = (
            f"Minimum-wage floor warning ({schedule.notification_id}): effective daily wage "
            f"INR {format_inr(effective_daily)}/day is below the statutory floor of "
            f"INR {format_inr(floor_daily)}/day for {skill_level} work "
            f"(shortfall INR {format_inr(total_shortfall)} total)."
        )
    else:
        shortfall_day = Decimal("0.00")
        total_shortfall = Decimal("0.00")
        warning_message = ""

    return WageFloorResult(
        is_below_floor=is_below,
        skill_level=skill_level.strip().lower(),
        total_labour_cost=format_inr(labour_dec),
        person_days=f"{days_dec.quantize(Decimal('0.01'))}",
        effective_daily_wage=format_inr(effective_daily),
        effective_hourly_wage=format_inr(effective_hourly),
        floor_daily_wage=format_inr(floor_daily),
        floor_hourly_wage=format_inr(floor_hourly),
        shortfall_per_day=format_inr(shortfall_day),
        total_wage_shortfall=format_inr(total_shortfall),
        notification_id=schedule.notification_id,
        notification_title=schedule.title,
        effective_date=schedule.effective_date,
        warning_message=warning_message,
    )
