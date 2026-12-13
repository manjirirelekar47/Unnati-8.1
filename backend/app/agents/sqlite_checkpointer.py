"""Persistent SQLite LangGraph checkpoint saver backed by UnnatiDatabase."""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Iterator, Sequence
from typing import TYPE_CHECKING, Any

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import (
    WRITES_IDX_MAP,
    BaseCheckpointSaver,
    ChannelVersions,
    Checkpoint,
    CheckpointMetadata,
    CheckpointTuple,
    get_checkpoint_id,
    get_checkpoint_metadata,
)

if TYPE_CHECKING:
    from app.db.database import UnnatiDatabase


class SqliteCheckpointSaver(BaseCheckpointSaver[str]):
    """Durable LangGraph checkpoint saver backed by SQLite tables.

    Replaces the volatile in-memory `MemorySaver` so paused human-approval threads
    and intermediate workflow state survive backend restarts.
    """

    def __init__(self, db: UnnatiDatabase | None = None) -> None:
        super().__init__()
        self._db = db
        self._fallback_lock = threading.RLock()
        self._fallback_conn: sqlite3.Connection | None = None
        self._ensure_tables()

    def _get_conn_and_lock(self) -> tuple[sqlite3.Connection, threading.RLock]:
        if self._db is not None:
            return self._db._conn, self._db._lock
        from app.db.database import get_db

        database = get_db()
        return database._conn, database._lock

    def _ensure_tables(self) -> None:
        conn, lock = self._get_conn_and_lock()
        with lock:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS agent_checkpoints (
                    thread_id TEXT NOT NULL,
                    checkpoint_ns TEXT NOT NULL DEFAULT '',
                    checkpoint_id TEXT NOT NULL,
                    parent_checkpoint_id TEXT,
                    checkpoint_type TEXT NOT NULL,
                    checkpoint_data BLOB NOT NULL,
                    metadata_type TEXT NOT NULL,
                    metadata_data BLOB NOT NULL,
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL DEFAULT (datetime('now')),
                    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id)
                );

                CREATE TABLE IF NOT EXISTS agent_checkpoint_blobs (
                    thread_id TEXT NOT NULL,
                    checkpoint_ns TEXT NOT NULL DEFAULT '',
                    channel TEXT NOT NULL,
                    version TEXT NOT NULL,
                    value_type TEXT NOT NULL,
                    value_data BLOB,
                    PRIMARY KEY (thread_id, checkpoint_ns, channel, version)
                );

                CREATE TABLE IF NOT EXISTS agent_checkpoint_writes (
                    thread_id TEXT NOT NULL,
                    checkpoint_ns TEXT NOT NULL DEFAULT '',
                    checkpoint_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    idx INTEGER NOT NULL,
                    channel TEXT NOT NULL,
                    value_type TEXT NOT NULL,
                    value_data BLOB,
                    task_path TEXT NOT NULL DEFAULT '',
                    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id, task_id, idx)
                );
                """
            )
            conn.commit()

    def _load_blobs(
        self,
        conn: sqlite3.Connection,
        thread_id: str,
        checkpoint_ns: str,
        versions: ChannelVersions,
    ) -> dict[str, Any]:
        channel_values: dict[str, Any] = {}
        for channel, version in versions.items():
            row = conn.execute(
                """
                SELECT value_type, value_data
                FROM agent_checkpoint_blobs
                WHERE thread_id = ? AND checkpoint_ns = ? AND channel = ? AND version = ?
                """,
                (thread_id, checkpoint_ns, channel, str(version)),
            ).fetchone()
            if row is None:
                continue
            v_type = str(row["value_type"])
            if v_type != "empty":
                v_bytes = bytes(row["value_data"] or b"")
                channel_values[channel] = self.serde.loads_typed((v_type, v_bytes))
        return channel_values

    def _ordered_writes(
        self,
        conn: sqlite3.Connection,
        thread_id: str,
        checkpoint_ns: str,
        checkpoint_id: str,
    ) -> list[tuple[str, str, Any]]:
        rows = conn.execute(
            """
            SELECT task_id, channel, value_type, value_data
            FROM agent_checkpoint_writes
            WHERE thread_id = ? AND checkpoint_ns = ? AND checkpoint_id = ?
            ORDER BY task_id, idx
            """,
            (thread_id, checkpoint_ns, checkpoint_id),
        ).fetchall()
        return [
            (
                str(row["task_id"]),
                str(row["channel"]),
                self.serde.loads_typed(
                    (str(row["value_type"]), bytes(row["value_data"] or b""))
                ),
            )
            for row in rows
        ]

    def put(
        self,
        config: RunnableConfig,
        checkpoint: Checkpoint,
        metadata: CheckpointMetadata,
        new_versions: ChannelVersions,
    ) -> RunnableConfig:
        c = checkpoint.copy()
        thread_id = str(config["configurable"]["thread_id"])
        checkpoint_ns = str(config["configurable"].get("checkpoint_ns", ""))
        values: dict[str, Any] = c.pop("channel_values")  # type: ignore[misc]
        parent_id = config["configurable"].get("checkpoint_id")

        ckpt_type, ckpt_bytes = self.serde.dumps_typed(c)
        merged_meta = get_checkpoint_metadata(config, metadata)
        meta_type, meta_bytes = self.serde.dumps_typed(merged_meta)
        try:
            meta_json = json.dumps(merged_meta, default=str)
        except Exception:
            meta_json = "{}"

        conn, lock = self._get_conn_and_lock()
        with lock:
            for k, v in new_versions.items():
                val_type, val_bytes = (
                    self.serde.dumps_typed(values[k])
                    if k in values
                    else ("empty", b"")
                )
                conn.execute(
                    """
                    INSERT OR REPLACE INTO agent_checkpoint_blobs (
                        thread_id, checkpoint_ns, channel, version, value_type, value_data
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        thread_id,
                        checkpoint_ns,
                        str(k),
                        str(v),
                        val_type,
                        bytes(val_bytes),
                    ),
                )

            conn.execute(
                """
                INSERT OR REPLACE INTO agent_checkpoints (
                    thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id,
                    checkpoint_type, checkpoint_data, metadata_type, metadata_data, metadata_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    thread_id,
                    checkpoint_ns,
                    str(checkpoint["id"]),
                    str(parent_id) if parent_id else None,
                    ckpt_type,
                    bytes(ckpt_bytes),
                    meta_type,
                    bytes(meta_bytes),
                    meta_json,
                ),
            )
            conn.commit()

        return {
            "configurable": {
                "thread_id": thread_id,
                "checkpoint_ns": checkpoint_ns,
                "checkpoint_id": checkpoint["id"],
            }
        }

    def put_writes(
        self,
        config: RunnableConfig,
        writes: Sequence[tuple[str, Any]],
        task_id: str,
        task_path: str = "",
    ) -> None:
        thread_id = str(config["configurable"]["thread_id"])
        checkpoint_ns = str(config["configurable"].get("checkpoint_ns", ""))
        checkpoint_id = str(config["configurable"]["checkpoint_id"])

        conn, lock = self._get_conn_and_lock()
        with lock:
            for idx, (channel, val) in enumerate(writes):
                mapped_idx = WRITES_IDX_MAP.get(channel, idx)
                if mapped_idx >= 0:
                    exists = conn.execute(
                        """
                        SELECT 1 FROM agent_checkpoint_writes
                        WHERE thread_id = ? AND checkpoint_ns = ? AND checkpoint_id = ?
                          AND task_id = ? AND idx = ?
                        LIMIT 1
                        """,
                        (thread_id, checkpoint_ns, checkpoint_id, task_id, mapped_idx),
                    ).fetchone()
                    if exists is not None:
                        continue
                val_type, val_bytes = self.serde.dumps_typed(val)
                conn.execute(
                    """
                    INSERT OR REPLACE INTO agent_checkpoint_writes (
                        thread_id, checkpoint_ns, checkpoint_id, task_id, idx,
                        channel, value_type, value_data, task_path
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        thread_id,
                        checkpoint_ns,
                        checkpoint_id,
                        task_id,
                        mapped_idx,
                        str(channel),
                        val_type,
                        bytes(val_bytes),
                        task_path,
                    ),
                )
            conn.commit()

    def get_tuple(self, config: RunnableConfig) -> CheckpointTuple | None:
        thread_id = str(config["configurable"]["thread_id"])
        checkpoint_ns = str(config["configurable"].get("checkpoint_ns", ""))
        checkpoint_id = get_checkpoint_id(config)

        conn, lock = self._get_conn_and_lock()
        with lock:
            if checkpoint_id:
                row = conn.execute(
                    """
                    SELECT checkpoint_id, parent_checkpoint_id,
                           checkpoint_type, checkpoint_data,
                           metadata_type, metadata_data
                    FROM agent_checkpoints
                    WHERE thread_id = ? AND checkpoint_ns = ? AND checkpoint_id = ?
                    """,
                    (thread_id, checkpoint_ns, checkpoint_id),
                ).fetchone()
            else:
                row = conn.execute(
                    """
                    SELECT checkpoint_id, parent_checkpoint_id,
                           checkpoint_type, checkpoint_data,
                           metadata_type, metadata_data
                    FROM agent_checkpoints
                    WHERE thread_id = ? AND checkpoint_ns = ?
                    ORDER BY checkpoint_id DESC
                    LIMIT 1
                    """,
                    (thread_id, checkpoint_ns),
                ).fetchone()

            if row is None:
                return None

            resolved_ckpt_id = str(row["checkpoint_id"])
            parent_ckpt_id = (
                str(row["parent_checkpoint_id"])
                if row["parent_checkpoint_id"]
                else None
            )
            checkpoint_: Checkpoint = self.serde.loads_typed(
                (str(row["checkpoint_type"]), bytes(row["checkpoint_data"]))
            )
            metadata = self.serde.loads_typed(
                (str(row["metadata_type"]), bytes(row["metadata_data"]))
            )
            channel_values = self._load_blobs(
                conn, thread_id, checkpoint_ns, checkpoint_["channel_versions"]
            )
            pending_writes = self._ordered_writes(
                conn, thread_id, checkpoint_ns, resolved_ckpt_id
            )

        resolved_config: RunnableConfig = (
            config
            if checkpoint_id
            else {
                "configurable": {
                    "thread_id": thread_id,
                    "checkpoint_ns": checkpoint_ns,
                    "checkpoint_id": resolved_ckpt_id,
                }
            }
        )
        return CheckpointTuple(
            config=resolved_config,
            checkpoint={**checkpoint_, "channel_values": channel_values},
            metadata=metadata,
            parent_config=(
                {
                    "configurable": {
                        "thread_id": thread_id,
                        "checkpoint_ns": checkpoint_ns,
                        "checkpoint_id": parent_ckpt_id,
                    }
                }
                if parent_ckpt_id
                else None
            ),
            pending_writes=pending_writes,
        )

    def list(
        self,
        config: RunnableConfig | None,
        *,
        filter: dict[str, Any] | None = None,
        before: RunnableConfig | None = None,
        limit: int | None = None,
    ) -> Iterator[CheckpointTuple]:
        where_clauses: list[str] = []
        params: list[Any] = []
        if config:
            where_clauses.append("thread_id = ?")
            params.append(str(config["configurable"]["thread_id"]))
            if config["configurable"].get("checkpoint_ns") is not None:
                where_clauses.append("checkpoint_ns = ?")
                params.append(str(config["configurable"]["checkpoint_ns"]))
            cfg_ckpt_id = get_checkpoint_id(config)
            if cfg_ckpt_id:
                where_clauses.append("checkpoint_id = ?")
                params.append(cfg_ckpt_id)

        if before and (before_ckpt_id := get_checkpoint_id(before)):
            where_clauses.append("checkpoint_id < ?")
            params.append(before_ckpt_id)

        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

        results: list[CheckpointTuple] = []
        conn, lock = self._get_conn_and_lock()
        with lock:
            rows = conn.execute(
                f"""
                SELECT thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id,
                       checkpoint_type, checkpoint_data, metadata_type, metadata_data
                FROM agent_checkpoints
                {where_sql}
                ORDER BY checkpoint_id DESC
                """,
                tuple(params),
            ).fetchall()

            remaining = limit
            for row in rows:
                metadata = self.serde.loads_typed(
                    (str(row["metadata_type"]), bytes(row["metadata_data"]))
                )
                if filter and not all(
                    query_value == metadata.get(query_key)
                    for query_key, query_value in filter.items()
                ):
                    continue
                if remaining is not None and remaining <= 0:
                    break
                if remaining is not None:
                    remaining -= 1

                t_id = str(row["thread_id"])
                ns = str(row["checkpoint_ns"])
                c_id = str(row["checkpoint_id"])
                p_id = (
                    str(row["parent_checkpoint_id"])
                    if row["parent_checkpoint_id"]
                    else None
                )
                checkpoint_: Checkpoint = self.serde.loads_typed(
                    (str(row["checkpoint_type"]), bytes(row["checkpoint_data"]))
                )
                channel_values = self._load_blobs(
                    conn, t_id, ns, checkpoint_["channel_versions"]
                )
                pending_writes = self._ordered_writes(conn, t_id, ns, c_id)
                results.append(
                    CheckpointTuple(
                        config={
                            "configurable": {
                                "thread_id": t_id,
                                "checkpoint_ns": ns,
                                "checkpoint_id": c_id,
                            }
                        },
                        checkpoint={**checkpoint_, "channel_values": channel_values},
                        metadata=metadata,
                        parent_config=(
                            {
                                "configurable": {
                                    "thread_id": t_id,
                                    "checkpoint_ns": ns,
                                    "checkpoint_id": p_id,
                                }
                            }
                            if p_id
                            else None
                        ),
                        pending_writes=pending_writes,
                    )
                )

        return iter(results)

    def delete_thread(self, thread_id: str) -> None:
        conn, lock = self._get_conn_and_lock()
        with lock:
            for tbl in (
                "agent_checkpoint_writes",
                "agent_checkpoint_blobs",
                "agent_checkpoints",
            ):
                conn.execute(f"DELETE FROM {tbl} WHERE thread_id = ?", (thread_id,))
            conn.commit()
