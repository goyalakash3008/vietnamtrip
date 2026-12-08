"""Vietnam Trip API.

Minimal FastAPI app for now — just health/root so the full infra path
(nginx -> /api/ -> uvicorn via systemd) can be wired and verified. The real
expense-splitting endpoints (groups, members, expenses, balances, settle-up)
land here later.

In production, nginx serves the built SPA and reverse-proxies /api/ to this
app on 127.0.0.1:8016, so routes are mounted under the /api prefix.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Vietnam Trip API", version="0.1.0")

# Only needed for local dev, where the Vite dev server (5173) calls the API
# cross-origin. In production everything is same-origin behind nginx.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "vietnamtrip-api"}


@app.get("/api/")
def root() -> dict[str, str]:
    return {"message": "Vietnam Trip API — coming soon", "version": "0.1.0"}
