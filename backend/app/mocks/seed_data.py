"""Seed data for UNNATI orders, proposals, payouts, and agent events."""

from __future__ import annotations

from app.schemas.api import (
    AgentEvent,
    Order,
    OrderPayoutSummary,
    PayoutMemberItem,
    Proposal,
)

SEED_ORDERS: list[Order] = [
    Order(
        id="ord-101",
        title="500 Cotton Tote Bags — District Fair",
        category="Tailoring & Textiles",
        quantity=500,
        unit="bags",
        deadlineDays=14,
        quotedRatePerUnit=85.0,
        buyerName="Maharashtra Rural Livelihood Mission",
        shgName="Savitri Mahila Bachat Gat",
        status="in_production",
        fairWageFloorPerUnit=68.0,
        estimatedMarginPct=20.0,
        createdAt="2026-12-01T09:00:00Z",
        updatedAt="2026-12-02T10:30:00Z",
    ),
    Order(
        id="ord-102",
        title="200kg Turmeric & Spice Gift Packs",
        category="Food Processing",
        quantity=200,
        unit="kg",
        deadlineDays=10,
        quotedRatePerUnit=240.0,
        buyerName="Sahyadri Agro Co-op",
        shgName="Annapurna SHG",
        status="awaiting_approval",
        fairWageFloorPerUnit=210.0,
        estimatedMarginPct=12.5,
        createdAt="2026-12-02T08:15:00Z",
        updatedAt="2026-12-02T11:00:00Z",
    ),
]

SEED_PROPOSALS: list[Proposal] = [
    Proposal(
        id="prop-201",
        orderId="ord-102",
        title="Fair Wage & Packaging Costing Proposal",
        summary="200kg turmeric packs at ₹240/kg with ₹210/kg fair wage floor.",
        proposedRatePerUnit=240.0,
        fairWageFloorPerUnit=210.0,
        status="pending",
        approvalsCount=2,
        requiredQuorum=3,
        createdAt="2026-12-02T09:30:00Z",
    ),
    Proposal(
        id="prop-202",
        orderId="ord-101",
        title="Cotton Tote Bags Allocation & Rate",
        summary="500 bags across 8 members at ₹85/bag.",
        proposedRatePerUnit=85.0,
        fairWageFloorPerUnit=68.0,
        status="approved",
        approvalsCount=4,
        requiredQuorum=3,
        createdAt="2026-12-01T10:00:00Z",
    ),
]

SEED_PAYOUT_SUMMARIES: dict[str, OrderPayoutSummary] = {
    "ord-101": OrderPayoutSummary(
        orderId="ord-101",
        totalNetPayout=34000.0,
        totalUnits=500,
        status="pending",
        members=[
            PayoutMemberItem(
                memberId="mem-1",
                memberName="Sunita Devi",
                unitsCompleted=150,
                grossAmount=10200.0,
                deductions=0.0,
                netAmount=10200.0,
                status="pending",
            ),
            PayoutMemberItem(
                memberId="mem-2",
                memberName="Kavita Patil",
                unitsCompleted=175,
                grossAmount=11900.0,
                deductions=0.0,
                netAmount=11900.0,
                status="pending",
            ),
            PayoutMemberItem(
                memberId="mem-3",
                memberName="Rekha Jadhav",
                unitsCompleted=175,
                grossAmount=11900.0,
                deductions=0.0,
                netAmount=11900.0,
                status="pending",
            ),
        ],
    )
}

SEED_AGENT_EVENTS: list[AgentEvent] = [
    AgentEvent(
        id="evt-1",
        orderId="ord-101",
        agentName="CostingAgent",
        eventType="costing_completed",
        message="Verified fair wage floor ₹68.0/unit for 500 Cotton Tote Bags.",
        timestamp="2026-12-01T09:05:00Z",
        metadata={"fairWageFloor": 68.0},
    ),
    AgentEvent(
        id="evt-2",
        orderId="ord-102",
        agentName="QuorumAgent",
        eventType="quorum_pending",
        message="2 of 3 SHG member approvals received for Spice Gift Packs.",
        timestamp="2026-12-02T11:00:00Z",
        metadata={"approvalsCount": 2, "requiredQuorum": 3},
    ),
]
