import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from database_and_seed import get_conn

ROLE_CATALOG = {
    "citizen": {
        "label": "Citizen",
        "title": "Citizen Applicant Portal",
        "allowed_views": ["citizen", "verifier"],
        "requires_dept_key": False,
        "badge": "CITIZEN",
    },
    "ri_va": {
        "label": "RI / VA",
        "title": "Field Verification (VA & RI)",
        "allowed_views": ["field", "verifier"],
        "requires_dept_key": True,
        "badge": "RI / VA",
    },
    "da": {
        "label": "DA",
        "title": "DA Signing Desk (DT / Tahsildar)",
        "allowed_views": ["signing", "verifier"],
        "requires_dept_key": True,
        "badge": "DA / TAHSILDAR",
    },
    "oversight": {
        "label": "AC / DC",
        "title": "District Oversight & Benchmark",
        "allowed_views": ["oversight", "verifier"],
        "requires_dept_key": True,
        "badge": "AC / DC",
    },
}

DEPT_AUTH_KEYS = {
    "ri_va": os.getenv("SAKSHYA_RIVA_KEY", "REV-RIVA-2026"),
    "da": os.getenv("SAKSHYA_DA_KEY", "REV-DA-2026"),
    "oversight": os.getenv("SAKSHYA_OVERSIGHT_KEY", "REV-DC-2026"),
}

_bearer = HTTPBearer(auto_error=False)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def verify_dept_key(role: str, provided_key: str) -> bool:
    expected = DEPT_AUTH_KEYS.get(role)
    if not expected:
        return False
    return hmac.compare_digest(provided_key.strip().upper(), expected.upper())


def safe_user_dict(row) -> dict:
    role = row["role"]
    meta = ROLE_CATALOG.get(role, ROLE_CATALOG["citizen"])
    return {
        "id": row["id"],
        "username": row["username"],
        "full_name": row["full_name"],
        "contact": row["contact"],
        "role": role,
        "role_label": row["role_label"] or meta["label"],
        "role_title": meta["title"],
        "badge": meta["badge"],
        "hobli": row["hobli"] or "",
        "kutumba_id": row["kutumba_id"] or "",
        "employee_id": row["employee_id"] or "",
        "allowed_views": meta["allowed_views"],
        "created_at": row["created_at"],
    }


def create_session(conn, user_row) -> str:
    raw_token = secrets.token_urlsafe(32)
    now = datetime.now()
    expires = now + timedelta(hours=24)
    conn.execute(
        "INSERT INTO sessions (token_hash, user_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
        (
            hash_token(raw_token),
            user_row["id"],
            user_row["role"],
            now.isoformat(timespec="seconds"),
            expires.isoformat(timespec="seconds"),
        ),
    )
    return raw_token


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
) -> dict:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in with your Sakshya account.",
        )

    thash = hash_token(credentials.credentials)
    conn = get_conn()
    row = conn.execute(
        """
        SELECT u.*, s.expires_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
        """,
        (thash,),
    ).fetchone()

    if not row:
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid. Please sign in again.",
        )

    if row["expires_at"] < datetime.now().isoformat(timespec="seconds"):
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (thash,))
        conn.commit()
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )

    user = safe_user_dict(row)
    user["_token_hash"] = thash
    conn.close()
    return user


def require_roles(*allowed_roles: str):
    def _checker(user: dict = Depends(get_current_user)) -> dict:
        if user["role"] not in allowed_roles:
            allowed_labels = ", ".join(
                ROLE_CATALOG[r]["label"] for r in allowed_roles if r in ROLE_CATALOG
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Access denied: '{user['role_label']}' clearance cannot access this resource. "
                    f"Required clearance: {allowed_labels}."
                ),
            )
        return user

    return _checker
