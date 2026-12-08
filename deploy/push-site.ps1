# Deploy the Vietnam Trip static coming-soon page to the GCP VM (Caddy).
#
#   Usage:  pwsh deploy\push-site.ps1
#
# What it does (idempotent):
#   1. scp site/index.html -> VM
#   2. ensure /opt/vietnamtrip/site exists and install the page there
#   3. ensure the vn.goyalakash.com block is present in /etc/caddy/Caddyfile
#   4. validate + reload Caddy
#
# The VM is the same box that runs hisaab/finance/atlas. This touches ONLY the vn
# site dir and appends a vn block to the Caddyfile — nothing else is modified.
$ErrorActionPreference = "Stop"

$key  = "$env:USERPROFILE\.ssh\google_compute_engine"
$vm   = "goyal_akash3008@34.67.190.218"   # current VM external IP (ephemeral; see docs/01-INFRASTRUCTURE.md)
$root = Split-Path $PSScriptRoot -Parent

Write-Host "==> Uploading coming-soon page"
scp -i $key -o BatchMode=yes "$root\site\index.html" "${vm}:~/vn-index.html"

Write-Host "==> Installing on VM + wiring Caddy"
ssh -i $key -o BatchMode=yes $vm @'
set -e
sudo mkdir -p /opt/vietnamtrip/site
sudo mv ~/vn-index.html /opt/vietnamtrip/site/index.html
sudo chown -R goyal_akash3008:goyal_akash3008 /opt/vietnamtrip

# Append the vn block to the Caddyfile only if it is not already there.
if ! grep -q "vn.goyalakash.com" /etc/caddy/Caddyfile; then
  sudo tee -a /etc/caddy/Caddyfile >/dev/null <<'CADDY'

vn.goyalakash.com {
    encode gzip
    tls /etc/caddy/certs/finance.pem /etc/caddy/certs/finance.key
    root * /opt/vietnamtrip/site
    file_server
}
CADDY
  echo "added vn block to Caddyfile"
else
  echo "vn block already present"
fi

sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
printf 'caddy: '; systemctl is-active caddy
printf 'local check: '; curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: vn.goyalakash.com' https://127.0.0.1 -k
'@

Write-Host "==> Done. Live at https://vn.goyalakash.com"
