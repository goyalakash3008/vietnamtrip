# Vietnam Trip 🇻🇳

A little Splitwise for our Vietnam crew — track shared expenses and settle up
without the maths. Lives at **https://vn.goyalakash.com**.

> **Status:** coming-soon page is **live**; the real expense-splitting app is
> scaffolded only. See [docs/00-CONTEXT.md](docs/00-CONTEXT.md).

## Layout

```
site/        Static coming-soon page (served live now)
frontend/    Vite + React + TS SPA  → builds to frontend/dist/ (phase 2)
backend/     FastAPI app            → uvicorn on 127.0.0.1:8016 (phase 2)
deploy/
  caddy/        vn.goyalakash.com Caddy site block
  systemd/      vietnamtrip-api systemd unit (phase 2)
  push-site.ps1 Deploy the coming-soon page to the VM
docs/        Context + infrastructure (source of truth)
```

## Infra, in one line

Cloudflare (proxied A record) → shared **GCP VM** → **Caddy** reverse proxy →
static page (now) / SPA + FastAPI (later). It coexists with the hisaab/finance and
atlas apps on the same box and reuses the `*.goyalakash.com` origin cert. Full
detail: [docs/01-INFRASTRUCTURE.md](docs/01-INFRASTRUCTURE.md).

## Deploy the coming-soon page

```powershell
pwsh deploy\push-site.ps1
```

Idempotent: uploads `site/index.html`, installs it at `/opt/vietnamtrip/site/`,
ensures the `vn.goyalakash.com` block is in `/etc/caddy/Caddyfile`, then validates
and reloads Caddy.

## Local development (phase 2 app)

```bash
# backend → http://127.0.0.1:8016
cd backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8016
```

```bash
# frontend → http://localhost:5173 (proxies /api to :8016)
cd frontend
npm install
npm run dev
```
