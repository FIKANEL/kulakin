#!/usr/bin/env bash
# First setup of the Kulakin VPS (Ubuntu). Safe to run again. Secrets are generated here and never printed.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
. /etc/os-release; echo "OS $PRETTY_NAME"
[ "$ID" = ubuntu ] || { echo "STOP: bukan Ubuntu"; exit 1; }

apt-get update -q >/dev/null
apt-get upgrade -yq >/dev/null
apt-get install -yq curl ca-certificates gnupg ufw fail2ban postgresql caddy unattended-upgrades >/dev/null
if ! node -v 2>/dev/null | grep -q '^v24'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash - >/dev/null
  apt-get install -yq nodejs >/dev/null
fi
command -v pm2 >/dev/null || npm i -g pm2 >/dev/null 2>&1

if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
timedatectl set-timezone Asia/Jakarta

ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw --force enable >/dev/null
systemctl enable --now fail2ban >/dev/null 2>&1

id kulakin >/dev/null 2>&1 || useradd -m -s /bin/bash kulakin
install -d -o kulakin -g kulakin /opt/kulakin
install -d -o root -g kulakin -m 750 /etc/kulakin
if [ ! -f /etc/kulakin/env ]; then
  DBPASS=$(openssl rand -hex 24)
  cd /tmp
  sudo -u postgres psql -qc "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='kulakin') THEN CREATE ROLE kulakin LOGIN; END IF; END \$\$;"
  sudo -u postgres psql -q <<SQL
ALTER ROLE kulakin PASSWORD '$DBPASS';
SQL
  sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='kulakin'" | grep -q 1 || sudo -u postgres createdb -O kulakin kulakin
  umask 027
  cat > /etc/kulakin/env <<ENV
DATABASE_URL=postgres://kulakin:$DBPASS@127.0.0.1:5432/kulakin
AUTH_SECRET=$(openssl rand -hex 32)
APP_URL=http://127.0.0.1:3000
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite
ENV
  chgrp kulakin /etc/kulakin/env
fi
echo "node $(node -v) | pm2 $(pm2 -v 2>/dev/null | tail -1) | $(psql --version) | caddy $(caddy version | cut -d' ' -f1)"
echo "listen:"; ss -ltnH | awk '{print $4}' | sort -u | tr '\n' ' '; echo
free -m | sed -n 2,3p; df -h / | tail -1
echo SELESAI_SETUP
