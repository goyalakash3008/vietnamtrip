# 01 — Infrastructure

The real, live infra. (An earlier scaffold of this repo assumed nginx + Tailscale;
that was wrong for this VM — the box uses **Caddy** and is reached over its
**public IP** behind Cloudflare. This doc is the source of truth.)

## The VM

- Shared **GCP VM**, SSH user `goyal_akash3008`, key `~/.ssh/google_compute_engine`.
- **External IP is ephemeral** — it changes when the VM restarts. As of
  2026-12-08 it is **`34.67.190.218`** (the hisaab docs still show the older
  `34.41.165.131`). If a deploy SSH times out, the IP has probably rotated: find
  the current one with `gcloud compute instances list` and update the IP in
  `deploy/push-site.ps1` (and the Cloudflare A record if it didn't auto-update).
- The same VM also runs **hisaab/finance** (`/opt/finance`, port 8015) and
  **atlas-travel** (`/opt/atlas`, port 8000). **Do not disturb them.**
- Vietnam Trip lives under **`/opt/vietnamtrip/`**:
  - `site/` — the static coming-soon page (phase 1, live now).
  - `app/` — the eventual cloned repo for the SPA + API (phase 2, not yet).

## Reverse proxy — Caddy (NOT nginx)

- Config: **`/etc/caddy/Caddyfile`** (root-owned). Caddy runs as the `caddy` user
  and hosts every site on the box as a block (duckdns dashboards, atlas nip.io,
  hisaab, finance, and now vn).
- The **vn block** (see `deploy/caddy/vn.goyalakash.com.caddy`) is **appended** to
  the Caddyfile. Phase 1 serves static files; phase 2 will reverse-proxy `/api/*`
  to the FastAPI app on port **8016** and serve the built SPA.

```
vn.goyalakash.com {
    encode gzip
    tls /etc/caddy/certs/finance.pem /etc/caddy/certs/finance.key
    root * /opt/vietnamtrip/site
    file_server
}
```

- **Always validate before reload:**
  `sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`
  then `sudo systemctl reload caddy`.

## TLS

- Reuses the existing **Cloudflare Origin wildcard cert** (`*.goyalakash.com`) at
  `/etc/caddy/certs/finance.{pem,key}` — so `vn` needs **no new cert**.
- **Gotcha (inherited from hisaab):** those cert files must be owned by the
  `caddy` user or the Caddy reload hangs with "permission denied".

## DNS + edge — Cloudflare

- `vn.goyalakash.com` is an **A record → VM external IP, Proxied (orange cloud)**,
  under the `goyalakash.com` zone on Cloudflare.
- Zone-wide **SSL/TLS = Full (strict)**: browser↔Cloudflare uses Cloudflare's edge
  cert; Cloudflare↔origin uses the Origin cert above (hence the `tls` line).
- **~100s Cloudflare proxy timeout** — any future API endpoint that can run longer
  must be backgrounded + polled (same lesson as hisaab's sync).
- A brand-new subdomain with a "Sign in with Google" page can trip Safe Browsing's
  phishing heuristics (hisaab hit this). The coming-soon page has no login, so it's
  fine for now; revisit when auth is added.

## Deploy

From the Windows dev machine, in `vietnamtrip/`:

```powershell
pwsh deploy\push-site.ps1
```

It scp's `site/index.html` to the VM, installs it at `/opt/vietnamtrip/site/`,
appends the vn block to the Caddyfile if missing, validates, and reloads Caddy.
Idempotent and safe to re-run.

### Verify

```bash
# on the VM, through Caddy (origin):
curl -s -o /dev/null -w '%{http_code}\n' -k -H 'Host: vn.goyalakash.com' https://127.0.0.1
# from anywhere, through Cloudflare:
curl -sI https://vn.goyalakash.com
```

## Users & sign-in

- **Google sign-in** (primary): reuses the Hisaab "Finance Dashboard" OAuth client.
- **Username/password** sign-in is enabled (`LOCAL_LOGIN=1` in `vn.env`) for users who
  shouldn't need Google. Create/manage them on the VM with the CLI:

  ```bash
  cd /opt/vietnamtrip/app/backend
  RUN="VN_DATA_DIR=/opt/vietnamtrip/data /opt/vietnamtrip/venv/bin/python manage.py"
  $RUN add-user <username> <password> "<Display Name>" [member|owner]
  $RUN set-password <username-or-email> <password>   # reset / add a password to any user
  $RUN del-user <username-or-email>
  $RUN list
  ```

  Password users get a synthetic `<username>@vn.local` email (the column is required)
  and never use Google. Only admitted emails/usernames can sign in (allow-list).

## Ports map (shared VM)

| App          | Port | Path             | Proxy block           |
| ------------ | ---- | ---------------- | --------------------- |
| hisaab/finance | 8015 | `/opt/finance` | `hisaab.goyalakash.com` + others |
| atlas-travel | 8000 | `/opt/atlas`     | `34-67-190-218.nip.io` |
| vietnamtrip (future API) | 8016 | `/opt/vietnamtrip` | `vn.goyalakash.com` |
