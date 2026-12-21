#!/usr/bin/env bash
# Mayju Wears — one-command setup for an Ubuntu server (Oracle Cloud Always Free).
# Installs Node.js, runs npm install, keeps the shop running 24/7 and adds free HTTPS.
# Run it again any time to update the shop to the latest code on GitHub.
#
#   curl -fsSL https://raw.githubusercontent.com/abishekshresth1223-commits/mayju-wears/main/deploy/oracle-setup.sh | sudo bash
#   (to use your own domain:  ... | sudo bash -s -- shop.example.com)
set -euo pipefail

REPO="https://github.com/abishekshresth1223-commits/mayju-wears.git"
APP_DIR=/opt/mayju-wears
DATA_DIR=/var/lib/mayju-wears
ENV_FILE=/etc/mayju-wears.env
step() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }

if [ "$(id -u)" -ne 0 ]; then echo "Please run with sudo"; exit 1; fi
export DEBIAN_FRONTEND=noninteractive

IP="$(curl -fsS https://api.ipify.org || curl -fsS https://ifconfig.me)"
DOMAIN="${1:-${IP//./-}.sslip.io}"

step "Installing system packages"
apt-get update -y
apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https iptables-persistent

step "Installing Node.js 22"
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -v

step "Downloading the shop"
id -u mayju >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin mayju
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --depth 1 origin main
  git -C "$APP_DIR" reset --hard origin/main
else
  rm -rf "$APP_DIR"
  git clone --depth 1 "$REPO" "$APP_DIR"
fi

step "npm install"
cd "$APP_DIR"
npm ci --omit=dev || npm install --omit=dev
mkdir -p "$DATA_DIR"
chown -R mayju:mayju "$APP_DIR" "$DATA_DIR"

if [ ! -f "$ENV_FILE" ]; then
  step "Choose your admin password"
  while true; do
    read -rsp "Admin password (8+ characters): " PW </dev/tty; echo
    [ "${#PW}" -ge 8 ] && break
    echo "Too short, try again."
  done
  umask 077
  cat > "$ENV_FILE" <<ENV
PORT=3000
DATA_DIR=$DATA_DIR
PUBLIC_URL=https://$DOMAIN
ADMIN_PASSWORD=$PW
ENV
else
  sed -i "s#^PUBLIC_URL=.*#PUBLIC_URL=https://$DOMAIN#" "$ENV_FILE"
fi

step "Starting the shop (runs 24/7, restarts by itself)"
cat > /etc/systemd/system/mayju-wears.service <<UNIT
[Unit]
Description=Mayju Wears online store
After=network.target

[Service]
User=mayju
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable mayju-wears
systemctl restart mayju-wears

step "Opening ports 80 and 443 in the server firewall"
for p in 80 443; do
  iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport "$p" -j ACCEPT
done
netfilter-persistent save

step "Installing Caddy for free HTTPS"
if ! command -v caddy >/dev/null; then
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi
cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
	encode gzip
	reverse_proxy localhost:3000
}
CADDY
systemctl reload caddy || systemctl restart caddy

sleep 3
if curl -fsS localhost:3000/api/settings >/dev/null; then
  printf '\n\033[1;32mDone! Your shop is live:\033[0m\n'
  echo "  Store:  https://$DOMAIN"
  echo "  Admin:  https://$DOMAIN/admin"
  echo
  echo "If the page doesn't open, check that ports 80 and 443 are allowed in Oracle's"
  echo "Security List (step 3 of the guide). The HTTPS certificate can take a minute."
else
  echo "The shop did not start. Show this to Claude:"
  journalctl -u mayju-wears -n 40 --no-pager
fi
