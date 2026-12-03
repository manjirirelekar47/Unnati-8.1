"""Server-side authentication and group/role resolution for UNNATI."""

from __future__ import annotations

import base64
import json
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Literal

from fastapi import Header, HTTPException, status

from app.core.config import get_settings

RoleName = Literal["leader", "member", "checker"]

DEMO_GROUP_ID = "11111111-1111-4111-8111-000000000001"
DEMO_ACCOUNTS: dict[RoleName, tuple[str, str]] = {
    "leader": ("22222222-2222-4222-8222-000000000001", "Group Coordinator (Demo)"),
    "member": ("22222222-2222-4222-8222-000000000002", "SHG Member (Demo)"),
    "checker": ("22222222-2222-4222-8222-000000000003", "Quality Checker (Demo)"),
}


@dataclass(frozen=True)
class RequestContext:
    """Authenticated caller identity resolved strictly on the server."""

    user_id: str
    group_id: str
    role: RoleName
    is_mock_mode: bool


def normalize_role(raw_role: str | None) -> RoleName:
    """Normalize supported role labels including frontend 'quality_checker'."""
    if not raw_role:
        return "leader"
    cleaned = raw_role.strip().lower()
    if cleaned in {"leader", "admin", "coordinator"}:
        return "leader"
    if cleaned == "member":
        return "member"
    if cleaned in {"checker", "quality_checker", "qc"}:
        return "checker"
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"Unsupported role: {raw_role!r}",
    )


def _decode_jwt_claims(token: str) -> dict[str, object]:
    """Decode JWT payload claims and enforce basic structural/expiry checks."""
    parts = token.strip().split(".")
    if len(parts) != 3 or not all(parts):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid bearer token format.",
        )
    payload_b64 = parts[1]
    padded = payload_b64 + "=" * (-len(payload_b64) % 4)
    try:
        raw_bytes = base64.urlsafe_b64decode(padded.encode("ascii"))
        claims = json.loads(raw_bytes.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid bearer token payload.",
        ) from exc

    if not isinstance(claims, dict):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed bearer token claims.",
        )

    exp = claims.get("exp")
    if isinstance(exp, (int, float)):
        now_ts = datetime.now(timezone.utc).timestamp()
        if exp < now_ts:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Bearer token has expired.",
            )

    user_id = str(claims.get("sub") or claims.get("user_id") or "").strip()
    group_id = str(claims.get("group_id") or "").strip()
    if not user_id or not group_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer token must include 'sub' and 'group_id' claims.",
        )
    return claims


def get_request_context(
    authorization: str | None = Header(default=None, alias="Authorization"),
    demo_role: str | None = Header(default=None, alias="X-Demo-Role"),
) -> RequestContext:
    """Resolve user_id, group_id, and role from Bearer token or (in MOCK_MODE only) X-Demo-Role."""
    settings = get_settings()

    if authorization:
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authorization header must use Bearer scheme.",
            )
        claims = _decode_jwt_claims(token)
        role = normalize_role(str(claims.get("role") or "member"))
        return RequestContext(
            user_id=str(claims.get("sub") or claims.get("user_id")),
            group_id=str(claims["group_id"]),
            role=role,
            is_mock_mode=settings.mock_mode,
        )

    if not settings.mock_mode:
        detail = (
            "X-Demo-Role header is accepted only when MOCK_MODE=true; "
            "Bearer authentication is required."
            if demo_role
            else "Authentication required (missing Authorization Bearer token)."
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=detail,
        )

    role = normalize_role(demo_role)
    user_id, _ = DEMO_ACCOUNTS[role]
    return RequestContext(
        user_id=user_id,
        group_id=DEMO_GROUP_ID,
        role=role,
        is_mock_mode=True,
    )
