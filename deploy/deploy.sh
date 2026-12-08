#!/usr/bin/env bash
#
# Deploy / update the Vietnam Trip app on the VM.
#
# Mirrors the hisaab pattern: nginx serves the built SPA from a dist/ folder and
# reverse-proxies /api/ to a FastAPI app managed by systemd on a local port.
#
# SAFE TO RE-RUN. Review it before running. It writes to /opt, /etc/systemd and
# /etc/nginx, so run it with sudo:
#
#     sudo RUN_USER=youruser ./deploy/deploy.sh
#
# Override any of the config vars below via the environment, e.g.:
#     sudo RUN_USER=akash PORT=8016 BRANCH=main ./deploy/deploy.sh
#
set -euo pipefail

# ---- config (override via env) --------------------------------------------
APP_DIR="${APP_DIR:-/opt/vietnamtrip}"
REPO_URL="${REPO_URL:-https://github.com/goyalakash3008/vietnamtrip.git}"
BRANCH="${BRANCH:-claude/great-archimedes-2tqk31}"
PORT="${PORT:-8016}"
SERVER_NAME="${SERVER_NAME:-vn.goyalakash.com}"
RUN_USER="${RUN_USER:-${SUDO_USER:-$(whoami)}}"
# ---------------------------------------------------------------------------

echo "==> app dir:   $APP_DIR"
echo "==> repo:      $REPO_URL ($BRANCH)"
echo "==> run user:  $RUN_USER"
echo "==> api port:  $PORT"
echo "==> server:    $SERVER_NAME"
echo

if [ "$(id -u)" -ne 0 ]; then
  echo "Please run with sudo (it writes to /opt, /etc/systemd, /etc/nginx)." >&2
  exit 1
fi

# 1) Code --------------------------------------------------------------------
if [ -d "$APP_DIR/app/.git" ]; then
  echo "==> updating existing checkout"
  git -C "$APP_DIR/app" fetch origin "$BRANCH"
  git -C "$APP_DIR/app" checkout "$BRANCH"
  git -C "$APP_DIR/app" reset --hard "origin/$BRANCH"
else
  echo "==> cloning fresh"
  mkdir -p "$APP_DIR"
  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR/app"
fi

# 2) Backend: venv + deps ----------------------------------------------------
echo "==> python venv + deps"
if [ ! -d "$APP_DIR/venv" ]; then
  python3 -m venv "$APP_DIR/venv"
fi
"$APP_DIR/venv/bin/pip" install --upgrade pip
"$APP_DIR/venv/bin/pip" install -r "$APP_DIR/app/backend/requirements.txt"

# 3) Frontend: build the SPA -> dist/ ---------------------------------------
echo "==> building frontend"
if ! command -v npm >/dev/null 2>&1; then
  echo "npm not found. Install Node.js 20+ on the VM first." >&2
  exit 1
fi
( cd "$APP_DIR/app/frontend" && npm ci && npm run build )

# 4) Ownership ---------------------------------------------------------------
chown -R "$RUN_USER":"$RUN_USER" "$APP_DIR"

# 5) systemd unit for the API ------------------------------------------------
echo "==> writing systemd unit"
cat > /etc/systemd/system/vietnamtrip-api.service <<UNIT
[Unit]
Description=Vietnam Trip API (FastAPI / uvicorn)
After=network.target

[Service]
Type=simple
User=$RUN_USER
WorkingDirectory=$APP_DIR/app/backend
ExecStart=$APP_DIR/venv/bin/uvicorn main:app --host 127.0.0.1 --port $PORT
Restart=always
RestartSec=3
Environment=PYTHONUNBUFFERED=1

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable vietnamtrip-api
systemctl restart vietnamtrip-api

# 6) nginx site --------------------------------------------------------------
# NAME-BASED block for vn only (no default_server), so hisaab's existing
# default_server block is untouched and keeps serving everything else.
echo "==> writing nginx site"
NGINX_SITE="/etc/nginx/sites-available/vietnamtrip.conf"
if [ ! -d /etc/nginx/sites-available ]; then
  # Some setups use conf.d instead of sites-available/enabled.
  NGINX_SITE="/etc/nginx/conf.d/vietnamtrip.conf"
fi

cat > "$NGINX_SITE" <<NGINX
server {
    listen 80;
    server_name $SERVER_NAME;

    client_max_body_size 25m;

    root $APP_DIR/app/frontend/dist;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 600s;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
NGINX

# Enable it (Debian/Ubuntu sites-enabled style).
if [ -d /etc/nginx/sites-enabled ] && [ "$NGINX_SITE" = "/etc/nginx/sites-available/vietnamtrip.conf" ]; then
  ln -sf "$NGINX_SITE" /etc/nginx/sites-enabled/vietnamtrip.conf
fi

nginx -t
systemctl reload nginx

echo
echo "==> done."
echo "    API check:  curl -s http://127.0.0.1:$PORT/api/health"
echo "    Site check: curl -s -H 'Host: $SERVER_NAME' http://127.0.0.1/api/health"
echo "    Then open:  https://$SERVER_NAME"
