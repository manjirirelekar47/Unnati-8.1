"""Server-side authentication and group/role resolution for UNNATI."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Literal

from fastapi import Header, HTTPException, Query, status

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


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(raw: str) -> bytes:
    padded = raw + "=" * (-len(raw) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def _sign_hmac(message: str, secret: str) -> str:
    digest = hmac.new(
        secret.encode("utf-8"),
        message.encode("utf-8"),
        hashlib.sha256,
    ).digest()
    return _b64url_encode(digest)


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


def create_session_token(
    *,
    user_id: str,
    group_id: str,
    role: RoleName,
    display_name: str = "",
    ttl_seconds: int = 86400,
) -> str:
    """Issue a signed HS256 JWT session token for API authentication."""
    settings = get_settings()
    now_ts = int(datetime.now(timezone.utc).timestamp())
    header_b64 = _b64url_encode(
        json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8")
    )
    payload_b64 = _b64url_encode(
        json.dumps(
            {
                "sub": user_id,
                "group_id": group_id,
                "role": role,
                "name": display_name,
                "iat": now_ts,
                "exp": now_ts + max(60, ttl_seconds),
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    signing_input = f"{header_b64}.{payload_b64}"
    signature = _sign_hmac(signing_input, settings.auth_secret)
    return f"{signing_input}.{signature}"


def create_buyer_payment_token(
    *,
    order_id: str,
    group_id: str,
    ttl_seconds: int = 30 * 86400,
) -> str:
    """Mint an HMAC-signed capability token scoped to one order's buyer portal."""
    settings = get_settings()
    now_ts = int(datetime.now(timezone.utc).timestamp())
    payload_b64 = _b64url_encode(
        json.dumps(
            {
                "scope": "buyer_payment",
                "order_id": order_id,
                "group_id": group_id,
                "exp": now_ts + max(300, ttl_seconds),
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    sig = _sign_hmac(payload_b64, settings.auth_secret)
    return f"{payload_b64}.{sig}"


def verify_buyer_payment_token(token: str, order_id: str) -> dict[str, object]:
    """Verify HMAC signature, expiry, scope, and order binding for buyer confirmation."""
    settings = get_settings()
    parts = token.strip().split(".")
    if len(parts) != 2 or not all(parts):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid buyer payment token format.",
        )
    payload_b64, provided_sig = parts
    expected_sig = _sign_hmac(payload_b64, settings.auth_secret)
    if not hmac.compare_digest(provided_sig, expected_sig):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid buyer payment token signature.",
        )
    try:
        claims = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Malformed buyer payment token.",
        ) from exc

    if not isinstance(claims, dict) or claims.get("scope") != "buyer_payment":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid buyer payment token scope.",
        )
    if str(claims.get("order_id") or "") != order_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Buyer payment token does not match this order.",
        )
    exp = claims.get("exp")
    if isinstance(exp, (int, float)) and exp < datetime.now(timezone.utc).timestamp():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Buyer payment link has expired.",
        )
    return claims


def _decode_jwt_claims(token: str) -> dict[str, object]:
    """Verify HS256 JWT signature and decode payload claims with mandatory expiry check."""
    parts = token.strip().split(".")
    if len(parts) != 3 or not all(parts):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid bearer token format.",
        )
    header_b64, payload_b64, signature_b64 = parts
    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid bearer token header.",
        ) from exc

    if not isinstance(header, dict) or header.get("alg") != "HS256":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unsupported bearer token algorithm.",
        )

    settings = get_settings()
    expected_sig = _sign_hmac(f"{header_b64}.{payload_b64}", settings.auth_secret)
    if not hmac.compare_digest(signature_b64, expected_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid bearer token signature.",
        )

    try:
        claims = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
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
    if not isinstance(exp, (int, float)) or isinstance(exp, bool):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer token must include a numeric 'exp' claim.",
        )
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


def get_stream_request_context(
    authorization: str | None = Header(default=None, alias="Authorization"),
    demo_role: str | None = Header(default=None, alias="X-Demo-Role"),
    token: str | None = Query(default=None),
) -> RequestContext:
    """Resolve auth context for SSE EventSource requests (supports ?token= when headers aren't available)."""
    resolved_auth = authorization
    if not resolved_auth and token and token.strip():
        resolved_auth = f"Bearer {token.strip()}"
    return get_request_context(authorization=resolved_auth, demo_role=demo_role)
