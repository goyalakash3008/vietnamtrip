# -*- coding: utf-8 -*-
"""Authentication — Google sign-in + JWT + an email allow-list.

Ported from the hisaab app and adapted to the trip model:
  * A Google sign-in is admitted only if the email is a known, active user
    (the owner, or someone the owner invited). No domain auto-provisioning.
  * Roles: 'owner' (manages users/trips) and 'member' (can add expenses to the
    trips they belong to). Members CAN write — this is a collaborative app — so
    the global gate only requires a valid token; owner-only endpoints use
    require_owner. Per-trip permissions are enforced in the trip endpoints.
  * The gate activates only when AUTH_ENABLED=1, so local dev runs open.
  * Invite model: when the owner adds someone's email, a (inactive-capable) user
    row is created so they can sign in; the trip_members row links by email.
"""
import base64
import datetime
import hashlib
import hmac
import os
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from starlette.responses import RedirectResponse
from authlib.integrations.starlette_client import OAuth, OAuthError
from jose import jwt, JWTError

from db import get_conn

# ── Config (all via env / .env on the server) ─────────────────────────────────
AUTH_ENABLED         = os.environ.get("AUTH_ENABLED", "0") == "1"
SECRET_KEY           = os.environ.get("AUTH_SECRET_KEY", "dev-secret-change-me")
GOOGLE_CLIENT_ID     = os.environ.get("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "")
GOOGLE_REDIRECT_URI  = os.environ.get("GOOGLE_REDIRECT_URI", "http://localhost:8016/api/auth/google/callback")
FRONTEND_URL         = os.environ.get("AUTH_FRONTEND_URL", "")   # blank = same origin
TOKEN_TTL_MIN        = int(os.environ.get("AUTH_TOKEN_TTL_MIN", "1440"))
OWNER_EMAIL          = os.environ.get("OWNER_EMAIL", "goyal.akash3008@gmail.com").lower()
OWNER_NAME           = os.environ.get("OWNER_NAME", "Akash")
OWNER_USERNAME       = os.environ.get("OWNER_USERNAME", "").lower()
OWNER_PASSWORD       = os.environ.get("OWNER_PASSWORD", "")   # if set, (re)seeds owner's local password
LOCAL_LOGIN_ENABLED  = os.environ.get("LOCAL_LOGIN", "1") == "1"
ALGO = "HS256"


# ── Password hashing (stdlib PBKDF2 — no extra deps) ──────────────────────────
def hash_password(pw: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, 200_000)
    return "pbkdf2$" + base64.b64encode(salt).decode() + "$" + base64.b64encode(dk).decode()


def verify_password(pw: str, stored: str) -> bool:
    try:
        _, salt_b64, dk_b64 = stored.split("$")
        salt, dk = base64.b64decode(salt_b64), base64.b64decode(dk_b64)
        test = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, 200_000)
        return hmac.compare_digest(test, dk)
    except Exception:
        return False


# ── Reversible password storage (owner-viewable member passwords) ─────────────
# The PBKDF2 hash above authenticates logins; it can't be reversed. To let the
# trip owner SEE a member's current password, we ALSO keep an encrypted-at-rest
# copy (Fernet, AES-128-CBC + HMAC) keyed off AUTH_SECRET_KEY. A DB leak alone
# doesn't expose passwords unless the server secret leaks with it. Rotating
# AUTH_SECRET_KEY makes old ciphertext undecryptable (reveal falls back to None).
def _fernet():
    from cryptography.fernet import Fernet
    key = base64.urlsafe_b64encode(hashlib.sha256(SECRET_KEY.encode()).digest())
    return Fernet(key)


def encrypt_secret(plaintext: str) -> str:
    return _fernet().encrypt(plaintext.encode()).decode()


def decrypt_secret(token) -> str | None:
    if not token:
        return None
    try:
        return _fernet().decrypt(str(token).encode()).decode()
    except Exception:
        return None


oauth = OAuth()
if GOOGLE_CLIENT_ID:
    oauth.register(
        name="google",
        client_id=GOOGLE_CLIENT_ID,
        client_secret=GOOGLE_CLIENT_SECRET,
        server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
        client_kwargs={"scope": "openid email profile"},
    )


# ── Users ─────────────────────────────────────────────────────────────────────
def init_users():
    """Seed the owner. Members are added later via /auth/users (invite by email)."""
    conn = get_conn()
    conn.execute(
        "INSERT OR IGNORE INTO users (email, name, role, active) VALUES (?,?,?,1)",
        (OWNER_EMAIL, OWNER_NAME, "owner"))
    # Keep the owner row an owner even if it pre-existed as a member.
    conn.execute("UPDATE users SET role='owner' WHERE email=?", (OWNER_EMAIL,))
    if OWNER_USERNAME:
        conn.execute("UPDATE users SET username=? WHERE email=?", (OWNER_USERNAME, OWNER_EMAIL))
    if OWNER_PASSWORD:
        conn.execute("UPDATE users SET password_hash=? WHERE email=?",
                     (hash_password(OWNER_PASSWORD), OWNER_EMAIL))
    conn.commit()
    conn.close()


def _by_email(email):
    conn = get_conn()
    r = conn.execute("SELECT * FROM users WHERE email=?", (email.lower(),)).fetchone()
    conn.close()
    return dict(r) if r else None


def _by_id(uid):
    conn = get_conn()
    r = conn.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    conn.close()
    return dict(r) if r else None


# ── JWT ───────────────────────────────────────────────────────────────────────
def create_token(uid) -> str:
    exp = datetime.datetime.utcnow() + datetime.timedelta(minutes=TOKEN_TTL_MIN)
    return jwt.encode({"sub": str(uid), "exp": exp}, SECRET_KEY, algorithm=ALGO)


def decode_token(token: str):
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=[ALGO]).get("sub")
    except JWTError:
        return None


def user_for_token(token: str):
    if not token:
        return None
    uid = decode_token(token)
    if not uid or not str(uid).isdigit():
        return None
    u = _by_id(int(uid))
    return u if (u and u["active"]) else None


# ── FastAPI dependencies ──────────────────────────────────────────────────────
bearer = HTTPBearer(auto_error=False)


def get_current_user(creds: HTTPAuthorizationCredentials = Depends(bearer)) -> dict:
    u = user_for_token(creds.credentials if creds else None)
    if not u:
        raise HTTPException(401, "Not authenticated")
    return u


def require_owner(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "owner":
        raise HTTPException(403, "Owner only")
    return user


# ── Routes ────────────────────────────────────────────────────────────────────
router = APIRouter()


def _fe(path: str) -> str:
    return f"{FRONTEND_URL}{path}"


@router.get("/config")
def auth_config():
    return {"auth_enabled": AUTH_ENABLED, "google": bool(GOOGLE_CLIENT_ID), "local": LOCAL_LOGIN_ENABLED}


@router.post("/login")
def local_login(body: dict):
    if not LOCAL_LOGIN_ENABLED:
        raise HTTPException(403, "Password login is disabled")
    ident = (body.get("username") or body.get("email") or "").lower().strip()
    pw = body.get("password") or ""
    if not ident or not pw:
        raise HTTPException(400, "Username and password are required")
    conn = get_conn()
    r = conn.execute(
        "SELECT * FROM users WHERE (LOWER(username)=? OR LOWER(email)=? OR LOWER(name)=?) AND active=1",
        (ident, ident, ident)).fetchone()
    conn.close()
    u = dict(r) if r else None
    if not u or not u.get("password_hash") or not verify_password(pw, u["password_hash"]):
        raise HTTPException(401, "Invalid username or password")
    return {"token": create_token(u["id"]),
            "user": {"email": u["email"], "name": u["name"], "role": u["role"]}}


@router.get("/google/login")
async def google_login(request: Request):
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(503, "Google sign-in is not configured (set GOOGLE_CLIENT_ID).")
    return await oauth.google.authorize_redirect(request, GOOGLE_REDIRECT_URI, prompt="select_account")


@router.get("/google/callback")
async def google_callback(request: Request):
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(503, "Google sign-in is not configured.")
    try:
        token = await oauth.google.authorize_access_token(request)
    except OAuthError:
        return RedirectResponse(_fe("/?auth_error=oauth"))
    info = token.get("userinfo") or {}
    email = (info.get("email") or "").lower()
    if not email or not info.get("email_verified", True):
        return RedirectResponse(_fe("/?auth_error=noemail"))
    u = _by_email(email)
    if not u:
        return RedirectResponse(_fe("/?auth_error=denied"))
    if not u["active"]:
        return RedirectResponse(_fe("/?auth_error=inactive"))
    # Capture name/avatar from Google on first/every sign-in (best-effort).
    conn = get_conn()
    conn.execute("UPDATE users SET name=COALESCE(name, ?), avatar=? WHERE id=?",
                 (info.get("name"), info.get("picture"), u["id"]))
    # Link this user to any trip_members invited by this email but not yet linked.
    conn.execute("UPDATE trip_members SET user_id=? WHERE LOWER(email)=? AND user_id IS NULL",
                 (u["id"], email))
    conn.commit()
    conn.close()
    # Token in the URL fragment (never sent to the server / logged). SPA reads it at root.
    return RedirectResponse(_fe(f"/#token={create_token(u['id'])}"))


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return {"id": user["id"], "email": user["email"], "name": user["name"],
            "role": user["role"], "avatar": user.get("avatar")}


# ── Owner: user / invite management ───────────────────────────────────────────
@router.get("/users")
def list_users(_: dict = Depends(require_owner)):
    conn = get_conn()
    rows = [dict(r) for r in conn.execute(
        "SELECT id,email,name,role,active,created_at FROM users ORDER BY id").fetchall()]
    conn.close()
    return rows


@router.post("/users")
def add_user(body: dict, _: dict = Depends(require_owner)):
    email = (body.get("email") or "").lower().strip()
    if not email or "@" not in email:
        raise HTTPException(400, "A valid email is required")
    role = body.get("role") if body.get("role") in ("member", "owner") else "member"
    conn = get_conn()
    if conn.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
        conn.close(); raise HTTPException(400, "That email already has access")
    conn.execute("INSERT INTO users (email,name,role,active) VALUES (?,?,?,1)",
                 (email, (body.get("name") or email), role))
    conn.commit(); conn.close()
    return {"ok": True}


@router.put("/users/{uid}")
def update_user(uid: int, body: dict, _: dict = Depends(require_owner)):
    u = _by_id(uid)
    if not u:
        raise HTTPException(404, "User not found")
    role = body.get("role", u["role"])
    if role not in ("member", "owner"):
        role = u["role"]
    active = 1 if body.get("active", u["active"]) else 0
    if u["role"] == "owner" and (role != "owner" or not active):
        conn = get_conn()
        n = conn.execute("SELECT COUNT(*) FROM users WHERE role='owner' AND active=1").fetchone()[0]
        conn.close()
        if n <= 1:
            raise HTTPException(400, "Can't remove the last active owner")
    conn = get_conn()
    conn.execute("UPDATE users SET name=?, role=?, active=? WHERE id=?",
                 (body.get("name", u["name"]), role, active, uid))
    conn.commit(); conn.close()
    return {"ok": True}


@router.delete("/users/{uid}")
def delete_user(uid: int, _: dict = Depends(require_owner)):
    u = _by_id(uid)
    if not u:
        raise HTTPException(404, "User not found")
    if u["email"] == OWNER_EMAIL:
        raise HTTPException(400, "Can't remove the owner account")
    conn = get_conn()
    conn.execute("DELETE FROM users WHERE id=?", (uid,))
    conn.commit(); conn.close()
    return {"ok": True}
