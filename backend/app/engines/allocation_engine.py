"""Deterministic skill- and capacity-aware work allocation engine for UNNATI."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Mapping, Sequence


class AllocationStatus(str, Enum):
    """Feasibility outcome for a task allocation recommendation."""

    FULLY_ALLOCATED = "fully_allocated"
    SHORTFALL = "shortfall"
    NO_ELIGIBLE_MEMBERS = "no_eligible_members"


@dataclass(frozen=True)
class AllocationWeights:
    """Weights controlling skill, capacity, and workload-balance priority.

    Default tunable weights from Section 17: skill 40%, capacity 35%, balance 25%.
    """

    skill_weight: float = 0.40
    capacity_weight: float = 0.35
    balance_weight: float = 0.25

    def __post_init__(self) -> None:
        total = self.skill_weight + self.capacity_weight + self.balance_weight
        if any(w < 0 for w in (self.skill_weight, self.capacity_weight, self.balance_weight)):
            raise ValueError("Allocation weights must be non-negative.")
        if abs(total - 1.0) > 1e-6:
            raise ValueError(f"Allocation weights must sum to 1.0, got {total:.4f}.")

    @classmethod
    def from_fairness_slider(cls, fairness_vs_speed: float) -> "AllocationWeights":
        """Interpolate weights from fairness-first (0.0) to speed/capacity-first (1.0).

        At 0.5, matches the default 0.40 / 0.35 / 0.25 split.
        """
        if not (0.0 <= fairness_vs_speed <= 1.0):
            raise ValueError("fairness_vs_speed must be in [0.0, 1.0].")
        if fairness_vs_speed <= 0.5:
            t = fairness_vs_speed / 0.5
            skill = 0.35 + 0.05 * t
            capacity = 0.15 + 0.20 * t
            balance = 1.0 - skill - capacity
        else:
            t = (fairness_vs_speed - 0.5) / 0.5
            skill = 0.40 - 0.05 * t
            capacity = 0.35 + 0.25 * t
            balance = 1.0 - skill - capacity
        return cls(
            skill_weight=round(skill, 4),
            capacity_weight=round(capacity, 4),
            balance_weight=round(1.0 - round(skill, 4) - round(capacity, 4), 4),
        )


@dataclass(frozen=True)
class MemberCapacityProfile:
    """Member skill, availability, and workload state used by the allocator."""

    member_id: str
    name: str
    skills: tuple[str, ...]
    available_capacity: int
    current_assigned_load: int = 0
    is_available: bool = True
    language: str = "mr"
    skill_proficiency: Mapping[str, float] = field(default_factory=dict)
    role: str = "member"
    does_production: bool = True

    @property
    def remaining_capacity(self) -> int:
        if not self.is_available:
            return 0
        return max(0, self.available_capacity - self.current_assigned_load)

    def has_skill(self, required_skill: str) -> bool:
        target = required_skill.strip().lower()
        return any(s.strip().lower() == target for s in self.skills)

    def proficiency_for(self, required_skill: str) -> float:
        target = required_skill.strip().lower()
        for skill, score in self.skill_proficiency.items():
            if skill.strip().lower() == target:
                return max(0.0, min(1.0, float(score)))
        return 1.0 if self.has_skill(required_skill) else 0.0


@dataclass(frozen=True)
class TaskAllocationRequest:
    """Task demand to distribute across eligible SHG members."""

    task_id: str
    task_name: str
    required_skill: str
    quantity_required: int
    due_date: str


@dataclass(frozen=True)
class MemberAssignmentPlan:
    """Single recommended member task card with explainable score components."""

    member_id: str
    member_name: str
    task_id: str
    task_name: str
    required_skill: str
    assigned_quantity: int
    due_date: str
    status: str
    skill_score: float
    capacity_score: float
    balance_score: float
    composite_score: float
    remaining_capacity_before: int
    remaining_capacity_after: int
    reason: str

    def to_dict(self) -> dict[str, object]:
        return {
            "member_id": self.member_id,
            "member_name": self.member_name,
            "task_id": self.task_id,
            "task_name": self.task_name,
            "required_skill": self.required_skill,
            "assigned_quantity": self.assigned_quantity,
            "due_date": self.due_date,
            "status": self.status,
            "skill_score": self.skill_score,
            "capacity_score": self.capacity_score,
            "balance_score": self.balance_score,
            "composite_score": self.composite_score,
            "remaining_capacity_before": self.remaining_capacity_before,
            "remaining_capacity_after": self.remaining_capacity_after,
            "reason": self.reason,
        }


@dataclass(frozen=True)
class ExcludedMemberNote:
    """Why a member was skipped (wrong skill, unavailable, or full load)."""

    member_id: str
    member_name: str
    reason_code: str
    reason: str

    def to_dict(self) -> dict[str, object]:
        return {
            "member_id": self.member_id,
            "member_name": self.member_name,
            "reason_code": self.reason_code,
            "reason": self.reason,
        }


@dataclass(frozen=True)
class AllocationPlanResult:
    """Full allocation output with assignments, shortfall alerts, and rescue options."""

    task_id: str
    task_name: str
    required_skill: str
    quantity_required: int
    allocated_quantity: int
    shortfall_quantity: int
    status: AllocationStatus
    is_feasible: bool
    weights: AllocationWeights
    assignments: tuple[MemberAssignmentPlan, ...]
    excluded_members: tuple[ExcludedMemberNote, ...]
    rescue_options: tuple[str, ...]
    summary: str

    def to_dict(self) -> dict[str, object]:
        return {
            "task_id": self.task_id,
            "task_name": self.task_name,
            "required_skill": self.required_skill,
            "quantity_required": self.quantity_required,
            "allocated_quantity": self.allocated_quantity,
            "shortfall_quantity": self.shortfall_quantity,
            "status": self.status.value,
            "is_feasible": self.is_feasible,
            "weights": {
                "skill_weight": self.weights.skill_weight,
                "capacity_weight": self.weights.capacity_weight,
                "balance_weight": self.weights.balance_weight,
            },
            "assignments": [a.to_dict() for a in self.assignments],
            "excluded_members": [e.to_dict() for e in self.excluded_members],
            "rescue_options": list(self.rescue_options),
            "summary": self.summary,
        }


def recommend_allocation(
    task: TaskAllocationRequest,
    members: Sequence[MemberCapacityProfile],
    *,
    weights: AllocationWeights | None = None,
    fairness_vs_speed: float | None = None,
) -> AllocationPlanResult:
    """Recommend fair, skill- and capacity-safe task assignments across SHG members."""
    if task.quantity_required <= 0:
        raise ValueError("quantity_required must be a positive integer.")
    if not task.required_skill.strip():
        raise ValueError("required_skill must not be empty.")

    active_weights = (
        AllocationWeights.from_fairness_slider(fairness_vs_speed)
        if fairness_vs_speed is not None
        else (weights or AllocationWeights())
    )

    eligible: list[MemberCapacityProfile] = []
    excluded: list[ExcludedMemberNote] = []

    for member in members:
        if member.available_capacity < 0 or member.current_assigned_load < 0:
            raise ValueError(f"Capacity/load for member {member.member_id!r} cannot be negative.")
        if member.role == "leader" and not member.does_production:
            excluded.append(
                ExcludedMemberNote(
                    member_id=member.member_id,
                    member_name=member.name,
                    reason_code="coordinator_only",
                    reason="Coordinator only",
                )
            )
            continue
        if not member.has_skill(task.required_skill):
            excluded.append(
                ExcludedMemberNote(
                    member_id=member.member_id,
                    member_name=member.name,
                    reason_code="wrong_skill",
                    reason=f"Does not have required skill '{task.required_skill}'.",
                )
            )
            continue
        if not member.is_available:
            excluded.append(
                ExcludedMemberNote(
                    member_id=member.member_id,
                    member_name=member.name,
                    reason_code="unavailable",
                    reason="Marked Busy this week",
                )
            )
            continue
        if member.remaining_capacity <= 0:
            excluded.append(
                ExcludedMemberNote(
                    member_id=member.member_id,
                    member_name=member.name,
                    reason_code="at_capacity",
                    reason="Remaining capacity is 0 units.",
                )
            )
            continue
        eligible.append(member)

    if not eligible:
        return AllocationPlanResult(
            task_id=task.task_id,
            task_name=task.task_name,
            required_skill=task.required_skill,
            quantity_required=task.quantity_required,
            allocated_quantity=0,
            shortfall_quantity=task.quantity_required,
            status=AllocationStatus.NO_ELIGIBLE_MEMBERS,
            is_feasible=False,
            weights=active_weights,
            assignments=(),
            excluded_members=tuple(excluded),
            rescue_options=(
                f"Add or upskill members with '{task.required_skill}'.",
                "Split the order or negotiate a later buyer deadline.",
            ),
            summary=(
                f"Cannot allocate {task.quantity_required} units of {task.task_name}: "
                f"no available members have skill '{task.required_skill}'."
            ),
        )

    max_rem_cap = max(m.remaining_capacity for m in eligible)
    max_load = max(m.current_assigned_load for m in eligible)

    scored: list[tuple[MemberCapacityProfile, float, float, float, float]] = []
    for member in eligible:
        skill_score = round(member.proficiency_for(task.required_skill), 4)
        capacity_score = round(member.remaining_capacity / max_rem_cap, 4) if max_rem_cap > 0 else 0.0
        balance_score = (
            round(1.0 - (member.current_assigned_load / max_load), 4)
            if max_load > 0
            else 1.0
        )
        composite = round(
            active_weights.skill_weight * skill_score
            + active_weights.capacity_weight * capacity_score
            + active_weights.balance_weight * balance_score,
            4,
        )
        scored.append((member, skill_score, capacity_score, balance_score, composite))

    # Deterministic tie-break: higher composite score, then lower current load, then member_id.
    scored.sort(key=lambda row: (-row[4], row[0].current_assigned_load, row[0].member_id))

    total_available = sum(m.remaining_capacity for m, *_ in scored)
    target_to_allocate = min(task.quantity_required, total_available)

    # Distribute proportionally to composite score while capping strictly at remaining_capacity,
    # then assign any remainder unit-by-unit in score order.
    allocations_by_id: dict[str, int] = {m.member_id: 0 for m, *_ in scored}
    if target_to_allocate == total_available:
        for member, *_ in scored:
            allocations_by_id[member.member_id] = member.remaining_capacity
    else:
        score_sum = sum(row[4] for row in scored) or float(len(scored))
        remaining = target_to_allocate

        for member, _, _, _, composite in scored:
            share = int((composite / score_sum) * target_to_allocate)
            capped = min(share, member.remaining_capacity, remaining)
            allocations_by_id[member.member_id] = capped
            remaining -= capped

        while remaining > 0:
            progressed = False
            for member, *_ in scored:
                if remaining == 0:
                    break
                if allocations_by_id[member.member_id] < member.remaining_capacity:
                    allocations_by_id[member.member_id] += 1
                    remaining -= 1
                    progressed = True
            if not progressed:
                break

    assignment_plans: list[MemberAssignmentPlan] = []
    for member, skill_score, capacity_score, balance_score, composite in scored:
        qty = allocations_by_id[member.member_id]
        if qty <= 0:
            continue
        assignment_plans.append(
            MemberAssignmentPlan(
                member_id=member.member_id,
                member_name=member.name,
                task_id=task.task_id,
                task_name=task.task_name,
                required_skill=task.required_skill,
                assigned_quantity=qty,
                due_date=task.due_date,
                status="not_started",
                skill_score=skill_score,
                capacity_score=capacity_score,
                balance_score=balance_score,
                composite_score=composite,
                remaining_capacity_before=member.remaining_capacity,
                remaining_capacity_after=member.remaining_capacity - qty,
                reason=(
                    f"Matched skill '{task.required_skill}' ({skill_score:.0%}), "
                    f"remaining capacity {member.remaining_capacity} units, "
                    f"prior load {member.current_assigned_load} units."
                ),
            )
        )

    allocated_total = sum(a.assigned_quantity for a in assignment_plans)
    shortfall = max(0, task.quantity_required - allocated_total)
    is_feasible = shortfall == 0
    status = AllocationStatus.FULLY_ALLOCATED if is_feasible else AllocationStatus.SHORTFALL

    rescue_options: tuple[str, ...] = ()
    if shortfall > 0:
        rescue_options = (
            f"Shortfall of {shortfall} units: split delivery into two batches.",
            "Extend due date so members gain additional capacity.",
            "Invite an adjacent SHG cluster member for overflow units.",
        )
        summary = (
            f"Allocated {allocated_total}/{task.quantity_required} units across {len(assignment_plans)} "
            f"skilled members; capacity shortfall of {shortfall} units."
        )
    else:
        summary = (
            f"Allocated all {allocated_total} units across {len(assignment_plans)} "
            f"skilled members within individual capacities."
        )

    return AllocationPlanResult(
        task_id=task.task_id,
        task_name=task.task_name,
        required_skill=task.required_skill,
        quantity_required=task.quantity_required,
        allocated_quantity=allocated_total,
        shortfall_quantity=shortfall,
        status=status,
        is_feasible=is_feasible,
        weights=active_weights,
        assignments=tuple(assignment_plans),
        excluded_members=tuple(excluded),
        rescue_options=rescue_options,
        summary=summary,
    )


def validate_manual_override(
    *,
    proposed_quantities: Mapping[str, int],
    members: Sequence[MemberCapacityProfile],
    required_skill: str,
    quantity_required: int,
) -> tuple[bool, list[str]]:
    """Validate leader edits to allocations against skill and capacity safety rules."""
    member_map = {m.member_id: m for m in members}
    errors: list[str] = []
    total = 0

    for member_id, qty in proposed_quantities.items():
        if qty < 0:
            errors.append(f"Member {member_id} cannot have a negative quantity ({qty}).")
            continue
        if qty == 0:
            continue
        member = member_map.get(member_id)
        if member is None:
            errors.append(f"Unknown member {member_id}.")
            continue
        if not member.has_skill(required_skill):
            errors.append(
                f"{member.name} lacks required skill '{required_skill}'."
            )
        if not member.is_available:
            errors.append(f"{member.name} is marked unavailable.")
        if qty > member.remaining_capacity:
            errors.append(
                f"{member.name} assigned {qty} units exceeds remaining capacity ({member.remaining_capacity})."
            )
        total += qty

    if total > quantity_required:
        errors.append(
            f"Total assigned ({total}) exceeds order requirement ({quantity_required})."
        )

    return len(errors) == 0, errors
