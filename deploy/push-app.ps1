# Deploy the full Vietnam Trip app (backend + built SPA) to the GCP VM.
#
#   pwsh deploy\push-app.ps1            # ship current frontend/dist + backend
#   pwsh deploy\push-app.ps1 -Build     # rebuild the SPA first, then ship
#
# The VM runs the FastAPI app under systemd (vietnamtrip-api, 127.0.0.1:8016) and
# Caddy reverse-proxies vn.goyalakash.com -> :8016. Secrets live in
# /opt/vietnamtrip/vn.env on the VM (NOT in git); this script never touches them.
param([switch]$Build)
$ErrorActionPreference = "Stop"

$key  = "$env:USERPROFILE\.ssh\google_compute_engine"
$vm   = "goyal_akash3008@34.67.190.218"   # current VM IP (ephemeral; see docs/01-INFRASTRUCTURE.md)
$root = Split-Path $PSScriptRoot -Parent
$tmp  = Join-Path $env:TEMP "vn_app.tgz"

if ($Build) {
  Write-Host "==> Building frontend"
  Push-Location "$root\frontend"; npm run build; Pop-Location
}

Write-Host "==> Packaging (backend + dist + deploy; no venv/data/secrets)"
# Windows bsdtar (tar.exe) rejects --force-local and handles drive-letter paths
# fine without it; only GNU tar (Git-Bash) needs the flag. This script runs under
# PowerShell → bsdtar, so no flag.
tar -czf $tmp -C $root `
  --exclude='backend/venv' --exclude='backend/data' --exclude='frontend/node_modules' `
  --exclude='*__pycache__*' --exclude='*.pyc' --exclude='.git' `
  backend frontend/dist deploy

Write-Host "==> Uploading + applying on VM"
scp -i $key -o BatchMode=yes $tmp "${vm}:~/vn_app.tgz"
ssh -i $key -o BatchMode=yes $vm @'
set -e
rm -rf /opt/vietnamtrip/app/frontend/dist
tar xzf ~/vn_app.tgz -C /opt/vietnamtrip/app
rm -f ~/vn_app.tgz
/opt/vietnamtrip/venv/bin/pip install -q -r /opt/vietnamtrip/app/backend/requirements.txt
sudo systemctl restart vietnamtrip-api
sleep 4
printf 'service: '; systemctl is-active vietnamtrip-api
printf 'health: '; for i in 1 2 3 4 5; do c=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8016/api/health); [ "$c" = "200" ] && break; sleep 2; done; echo $c
'@
Remove-Item $tmp -ErrorAction SilentlyContinue
Write-Host "==> Done. Live at https://vn.goyalakash.com"
