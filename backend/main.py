"""Vietnam Trip API.

Mirrors the hisaab app: FastAPI serving the built SPA and the /api/* routes, behind
Caddy on the shared VM (port 8016). Auth = Google sign-in + JWT with an email
allow-list (see auth.py). The expense/split/settlement endpoints land in Phase 2;
Phase 1 is foundation: DB, auth, app shell.
"""
import os as _os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import auth as _auth
from db import get_conn, init_db

app = FastAPI(title="Vietnam Trip API", version="0.2.0")

# Local dev only: the Vite dev server (5173) calls the API cross-origin. In prod
# everything is same-origin behind Caddy.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Starlette session — authlib stashes the OAuth state/nonce here during the redirect.
from starlette.middleware.sessions import SessionMiddleware
app.add_middleware(SessionMiddleware, secret_key=_auth.SECRET_KEY, same_site="lax")

app.include_router(_auth.router, prefix="/api/auth", tags=["auth"])

import api_trip
app.include_router(api_trip.router, prefix="/api", tags=["trip"])

# Paths reachable without a token (the login handshake + health).
_AUTH_PUBLIC = ("/api/auth/google/", "/api/auth/config", "/api/auth/login", "/api/health")


@app.middleware("http")
async def _auth_gate(request, call_next):
    """When AUTH_ENABLED: every /api/* needs a valid token (except the public paths).
    Members and owner can both write — this is a collaborative app — so there's no
    blanket write restriction here; owner-only + per-trip checks live in the routes.
    Off by default so local dev runs open."""
    if _auth.AUTH_ENABLED:
        p = request.url.path
        if p.startswith("/api/") and not any(p.startswith(x) for x in _AUTH_PUBLIC):
            authz = request.headers.get("authorization", "")
            token = authz[7:].strip() if authz[:7].lower() == "bearer " else None
            user = _auth.user_for_token(token)
            if not user:
                return JSONResponse({"detail": "Not authenticated"}, status_code=401)
            request.state.user = user
    return await call_next(request)


@app.on_event("startup")
def _startup():
    try:
        init_db()
        _auth.init_users()
    except Exception as e:  # never crash-loop on a transient lock
        print(f"[startup] init deferred: {e}")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "service": "vietnamtrip-api", "version": "0.2.0"}


@app.get("/api/trips")
def list_trips(request: Request):
    """Trips the signed-in user belongs to (or all, for the owner). Access is enforced
    by the global gate when AUTH_ENABLED; in open dev mode there's no user, so we show
    the owner view. Phase 1 stub — rows appear once trip creation lands in Phase 2."""
    user = getattr(request.state, "user", None)
    conn = get_conn()
    if user is None or user["role"] == "owner":
        rows = conn.execute("SELECT * FROM trips WHERE archived=0 ORDER BY id DESC").fetchall()
    else:
        rows = conn.execute(
            """SELECT t.* FROM trips t
               JOIN trip_members m ON m.trip_id = t.id
               WHERE t.archived=0 AND m.user_id=? ORDER BY t.id DESC""",
            (user["id"],)).fetchall()
    conn.close()
    return [dict(r) for r in rows]


# ── Serve the built SPA (prod) ────────────────────────────────────────────────
from fastapi.staticfiles import StaticFiles


class _SPAStatics(StaticFiles):
    """Long-cache hashed assets; always revalidate index.html so a deploy's new
    bundle is picked up without a manual hard-refresh."""
    async def get_response(self, path, scope):
        resp = await super().get_response(path, scope)
        if path in ("", ".", "index.html") or path.endswith("/index.html"):
            resp.headers["Cache-Control"] = "no-cache, must-revalidate"
        elif path.startswith("assets/"):
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp


_DIST = _os.path.join(_os.path.dirname(__file__), "..", "frontend", "dist")
if _os.path.isdir(_DIST):
    app.mount("/", _SPAStatics(directory=_DIST, html=True), name="ui")
