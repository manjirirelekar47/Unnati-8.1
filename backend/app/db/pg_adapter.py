"""PostgreSQL / Supabase psycopg v3 connection adapter matching UnnatiDatabase SQLite calls."""

from __future__ import annotations

import re
from typing import Any, Callable, Sequence

_INSERT_OR_REPLACE_RE = re.compile(
    r"INSERT\s+OR\s+REPLACE\s+INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*\((.+)\)",
    re.IGNORECASE | re.DOTALL,
)
_PRAGMA_TABLE_INFO_RE = re.compile(
    r"PRAGMA\s+table_info\(\s*([a-zA-Z0-9_]+)\s*\)",
    re.IGNORECASE,
)

_TABLE_CONFLICT_KEYS: dict[str, tuple[str, ...]] = {
    "user_profiles": ("user_id",),
    "agent_memory": ("group_id", "memory_key"),
    "payout_settlements": ("group_id", "order_id", "recipient_id", "recipient_role"),
    "member_quality_inspections": ("group_id", "order_id", "member_id", "stage"),
    "http_idempotency_records": ("idempotency_key",),
    "rag_documents": ("doc_id",),
    "agent_checkpoints": ("thread_id", "checkpoint_ns", "checkpoint_id"),
    "agent_checkpoint_blobs": ("thread_id", "checkpoint_ns", "channel", "version"),
    "agent_checkpoint_writes": ("thread_id", "checkpoint_ns", "checkpoint_id", "task_id", "idx"),
    "work_offers": ("group_id", "order_id", "member_id"),
}


def _translate_qmark_placeholders(sql: str) -> str:
    """Replace unquoted `?` SQL placeholders with PostgreSQL `%s` placeholders."""
    out: list[str] = []
    in_single = False
    i = 0
    length = len(sql)
    while i < length:
        ch = sql[i]
        if ch == "'":
            out.append(ch)
            if in_single and i + 1 < length and sql[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            in_single = not in_single
        elif ch == "?" and not in_single:
            out.append("%s")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


def _rewrite_sqlite_sql_to_postgres(sql: str) -> str:
    """Translate lightweight SQLite idioms into PostgreSQL-compatible SQL."""
    stripped = sql.strip()
    if stripped.upper().startswith("PRAGMA FOREIGN_KEYS"):
        return "SELECT 1"

    pragma_match = _PRAGMA_TABLE_INFO_RE.match(stripped)
    if pragma_match:
        tbl = pragma_match.group(1)
        return (
            "SELECT column_name AS name "
            "FROM information_schema.columns "
            f"WHERE table_schema = 'public' AND table_name = '{tbl}' "
            "ORDER BY ordinal_position"
        )

    translated = _translate_qmark_placeholders(stripped)
    translated = re.sub(
        r"datetime\(\s*'now'\s*\)", "NOW()", translated, flags=re.IGNORECASE
    )

    replace_match = _INSERT_OR_REPLACE_RE.match(translated)
    if replace_match:
        table = replace_match.group(1).strip()
        cols = [c.strip() for c in replace_match.group(2).split(",")]
        values_expr = replace_match.group(3).strip()
        conflict_cols = _TABLE_CONFLICT_KEYS.get(table, (cols[0],))
        conflict_set = set(conflict_cols)
        updates = [f"{col} = EXCLUDED.{col}" for col in cols if col not in conflict_set]
        conflict_sql = ", ".join(conflict_cols)
        if updates:
            return (
                f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({values_expr}) "
                f"ON CONFLICT ({conflict_sql}) DO UPDATE SET {', '.join(updates)}"
            )
        return (
            f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({values_expr}) "
            f"ON CONFLICT ({conflict_sql}) DO NOTHING"
        )

    return translated


class _EmptyNoopCursor:
    def fetchone(self) -> Any:
        return None

    def fetchall(self) -> list[Any]:
        return []


class PostgresCursorAdapter:
    """Wrap a psycopg cursor so `.execute()` accepts SQLite `?` parameters."""

    def __init__(self, pg_cursor: Any) -> None:
        self._cur = pg_cursor

    def execute(self, sql: str, params: Sequence[Any] = ()) -> Any:
        pg_sql = _rewrite_sqlite_sql_to_postgres(sql)
        if pg_sql == "SELECT 1":
            return _EmptyNoopCursor()
        self._cur.execute(pg_sql, tuple(params))
        return self

    def fetchone(self) -> Any:
        return self._cur.fetchone()

    def fetchall(self) -> list[Any]:
        return list(self._cur.fetchall())


class PostgresConnectionAdapter:
    """Expose a `sqlite3.Connection`-compatible API over a PostgreSQL connection."""

    def __init__(
        self,
        database_url: str,
        *,
        connector: Callable[..., Any] | None = None,
    ) -> None:
        if connector is not None:
            self._conn = connector(database_url)
        else:
            try:
                import psycopg
                from psycopg.rows import dict_row
            except ImportError as exc:
                raise RuntimeError(
                    "DATABASE_URL points to PostgreSQL, but 'psycopg' is not installed. "
                    "Install psycopg[binary]>=3.2.0 or unset DATABASE_URL to use SQLite."
                ) from exc
            self._conn = psycopg.connect(database_url, row_factory=dict_row)
        self.row_factory: Any = None

    def execute(self, sql: str, params: Sequence[Any] = ()) -> Any:
        cur = self.cursor()
        return cur.execute(sql, params)

    def executescript(self, sql_script: str) -> None:
        statements: list[str] = []
        buf: list[str] = []
        in_single = False
        for line in sql_script.splitlines():
            stripped = line.strip()
            if stripped.startswith("--"):
                continue
            buf.append(line)
            for ch in line:
                if ch == "'":
                    in_single = not in_single
                elif ch == ";" and not in_single:
                    stmt = "\n".join(buf).strip()
                    if stmt and stmt != ";":
                        statements.append(stmt)
                    buf = []
        tail = "\n".join(buf).strip()
        if tail:
            statements.append(tail)

        for stmt in statements:
            cur = self._conn.cursor()
            cur.execute(stmt)
        self._conn.commit()

    def cursor(self) -> PostgresCursorAdapter:
        return PostgresCursorAdapter(self._conn.cursor())

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()
