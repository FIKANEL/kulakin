#!/usr/bin/env bash
# HTTPS front door + key-only SSH.
set -euo pipefail
cat > /etc/caddy/Caddyfile <<'C'
kulakin.my.id {
	encode gzip
	reverse_proxy 127.0.0.1:3000 {
		# The app limits visitors per address: always the real one, never what the visitor sends.
		header_up X-Real-IP {remote_host}
		header_up X-Forwarded-For {remote_host}
	}
}
www.kulakin.my.id {
	redir https://kulakin.my.id{uri} permanent
}
C
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -1
systemctl enable caddy >/dev/null 2>&1; systemctl reload caddy || systemctl restart caddy

[ -s /root/.ssh/authorized_keys ] || { echo "STOP: no key"; exit 1; }
cat > /etc/ssh/sshd_config.d/00-kulakin.conf <<'S'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
S
sshd -t && systemctl reload ssh
sshd -T | grep -E '^(passwordauthentication|permitrootlogin|kbdinteractiveauthentication)'
echo SELESAI_WEB
