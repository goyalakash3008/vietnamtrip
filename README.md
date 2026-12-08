# Vietnam Trip 🇻🇳

A little Splitwise for our Vietnam crew — track shared expenses and settle up
without the maths. Lives at **https://vn.goyalakash.com**.

> Status: **coming-soon page + infra scaffold**. The real expense-splitting
> features come next.

## Stack

Mirrors the hisaab app so deployment on the same VM is identical:

| Layer     | Tech                                   |
| --------- | -------------------------------------- |
| Frontend  | Vite + React + TypeScript (built SPA)  |
| Backend   | FastAPI + uvicorn (Python)             |
| Process   | systemd unit `vietnamtrip-api`         |
| Web server| nginx (serves SPA, proxies `/api/`)    |
| Edge      | Cloudflare → VM over Tailscale         |

## Layout

```
frontend/   Vite + React SPA  →  builds to frontend/dist/ (served by nginx)
backend/    FastAPI app        →  run by uvicorn on 127.0.0.1:8016
deploy/     nginx conf, systemd unit, deploy.sh
```

## How it fits on the VM (alongside hisaab)

hisaab is the nginx `default_server` (catch-all). vn is added as a **name-based**
`server` block (`server_name vn.goyalakash.com`, no `default_server`), so:

- requests for `vn.goyalakash.com` → vn's block → vn's `dist/` and port **8016**
- everything else (incl. `hisaab.goyalakash.com`) → the default_server → hisaab

**No changes to hisaab are needed.** The two coexist. Ports differ (hisaab 8015,
vn 8016); paths differ (`/opt/finance` vs `/opt/vietnamtrip`).

DNS for `vn.goyalakash.com` is already a proxied A record to the VM (Cloudflare).

## Local development

Two terminals:

```bash
# backend  → http://127.0.0.1:8016
cd backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8016
```

```bash
# frontend → http://localhost:5173  (proxies /api to :8016)
cd frontend
npm install
npm run dev
```

## Deploy to the VM

The DNS is done; this wires nginx + systemd. On the VM:

```bash
git clone https://github.com/goyalakash3008/vietnamtrip.git /tmp/vietnamtrip-src
cd /tmp/vietnamtrip-src
sudo RUN_USER=<the-user-hisaab-runs-as> ./deploy/deploy.sh
```

`deploy.sh` is idempotent and safe to re-run on every update. It:

1. clones/updates the repo into `/opt/vietnamtrip/app`
2. creates the Python venv and installs backend deps
3. `npm ci && npm run build` → `frontend/dist/`
4. writes + starts the `vietnamtrip-api` systemd unit (port 8016)
5. writes + enables the nginx site, runs `nginx -t`, reloads nginx

Find the user hisaab runs as (so vn matches):

```bash
systemctl show finance-api -p User
```

### Verify

```bash
curl -s http://127.0.0.1:8016/api/health                        # backend direct
curl -s -H 'Host: vn.goyalakash.com' http://127.0.0.1/api/health # through nginx
```

Then open https://vn.goyalakash.com.

### Notes

- Deploys from branch `claude/great-archimedes-2tqk31` by default (override with
  `BRANCH=main`). Merge to `main` when you want that to be the deploy branch.
- If your nginx uses `conf.d/` instead of `sites-available/`+`sites-enabled/`,
  the script detects it and writes there instead.
- If `/api/` uses a different port on your VM, pass `PORT=...`.
