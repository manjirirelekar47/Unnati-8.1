"""Compiled LangGraph multi-agent workflow with Supervisor, Critic loop, and Human Gate."""

from __future__ import annotations

import uuid
from typing import Any

from langgraph.graph import END, START, StateGraph

from app.core.auth import RequestContext
from app.db.database import CrossGroupAccessError, UnnatiDatabase, get_db
from app.llm import LLMGateway, get_llm_gateway

from .nodes import (
    AgentGraphState,
    critic_node,
    fallback_node,
    human_approval_gate_node,
    persist_and_gate_node,
    specialist_node,
    supervisor_node,
)
from .sqlite_checkpointer import SqliteCheckpointSaver


def _route_after_critic(state: AgentGraphState) -> str:
    if state.get("critic_passed"):
        return "persist_and_gate"
    if int(state.get("retry_count") or 0) <= 1:
        return "specialist"
    return "fallback"


def _route_after_persist(state: AgentGraphState) -> str:
    if state.get("requires_human_approval"):
        return "human_approval_gate"
    return END


def build_unnati_graph(
    *, checkpointer: Any | None = None, db: UnnatiDatabase | None = None
) -> Any:
    """Build and compile the UNNATI Supervisor -> Specialist -> Critic -> Gate LangGraph."""
    builder = StateGraph(AgentGraphState)
    builder.add_node("supervisor", supervisor_node)
    builder.add_node("specialist", specialist_node)
    builder.add_node("critic", critic_node)
    builder.add_node("fallback", fallback_node)
    builder.add_node("persist_and_gate", persist_and_gate_node)
    builder.add_node("human_approval_gate", human_approval_gate_node)

    builder.add_edge(START, "supervisor")
    builder.add_edge("supervisor", "specialist")
    builder.add_edge("specialist", "critic")
    builder.add_conditional_edges(
        "critic",
        _route_after_critic,
        {
            "persist_and_gate": "persist_and_gate",
            "specialist": "specialist",
            "fallback": "fallback",
        },
    )
    builder.add_edge("fallback", "persist_and_gate")
    builder.add_conditional_edges(
        "persist_and_gate",
        _route_after_persist,
        {
            "human_approval_gate": "human_approval_gate",
            END: END,
        },
    )
    builder.add_edge("human_approval_gate", END)

    resolved_checkpointer = (
        checkpointer if checkpointer is not None else SqliteCheckpointSaver(db=db)
    )
    return builder.compile(
        checkpointer=resolved_checkpointer,
        interrupt_before=["human_approval_gate"],
    )


def run_agent_workflow(
    *,
    trigger_event: str,
    ctx: RequestContext,
    order_id: str | None = None,
    language: str = "en",
    input_payload: dict[str, Any] | None = None,
    thread_id: str | None = None,
    run_id: str | None = None,
    db: UnnatiDatabase | None = None,
    gateway: LLMGateway | None = None,
    checkpointer: Any | None = None,
) -> dict[str, Any]:
    """Execute the LangGraph workflow synchronously up to completion or human approval gate."""
    database = db or get_db()
    llm_gateway = gateway or get_llm_gateway()
    resolved_thread = thread_id or str(uuid.uuid4())
    resolved_run = run_id or str(uuid.uuid4())

    if order_id:
        # Enforce strict group ownership before any agent step runs.
        order = database.get_order(order_id, group_id=ctx.group_id)
        if order is None:
            raise ValueError(f"Order '{order_id}' not found in group '{ctx.group_id}'.")

    graph = build_unnati_graph(checkpointer=checkpointer, db=database)
    initial_state: AgentGraphState = {
        "run_id": resolved_run,
        "thread_id": resolved_thread,
        "group_id": ctx.group_id,
        "user_id": ctx.user_id,
        "role": ctx.role,
        "language": language,
        "trigger_event": trigger_event,
        "order_id": order_id,
        "input_payload": dict(input_payload or {}),
    }
    config = {
        "configurable": {
            "thread_id": resolved_thread,
            "db": database,
            "gateway": llm_gateway,
        }
    }
    result = graph.invoke(initial_state, config=config)
    return dict(result)


def resume_agent_workflow(
    *,
    thread_id: str,
    decision: str,
    ctx: RequestContext,
    channel: str = "app",
    comment: str | None = None,
    already_decided: bool = False,
    db: UnnatiDatabase | None = None,
    gateway: LLMGateway | None = None,
    checkpointer: Any | None = None,
) -> dict[str, Any]:
    """Resume a paused human-gate checkpoint after verifying group ownership."""
    database = db or get_db()
    llm_gateway = gateway or get_llm_gateway()
    graph = build_unnati_graph(checkpointer=checkpointer, db=database)
    config = {
        "configurable": {
            "thread_id": thread_id,
            "db": database,
            "gateway": llm_gateway,
        }
    }
    snapshot = graph.get_state(config)
    state_values = getattr(snapshot, "values", None) or {}
    if not state_values:
        raise ValueError(f"No paused workflow checkpoint found for thread_id='{thread_id}'.")
    if state_values.get("group_id") != ctx.group_id:
        raise CrossGroupAccessError("Workflow checkpoint belongs to another SHG group.")

    graph.update_state(
        config,
        {
            "human_decision": {
                "decision": decision,
                "channel": channel,
                "comment": comment,
                "actor_id": ctx.user_id,
                "already_decided": already_decided,
            }
        },
    )
    resumed = graph.invoke(None, config=config)
    return dict(resumed)
