#!/usr/bin/env bash
# Installs /tmp/kulakin.tgz (git archive of one commit) as a new release. Usage: deploy.sh <commit>
set -euo pipefail
R=/opt/kulakin/$1
install -d -o kulakin -g kulakin "$R"
tar -xzf /tmp/kulakin.tgz -C "$R"; chown -R kulakin:kulakin "$R"
cat > /opt/kulakin/run.sh <<'SH'
#!/usr/bin/env bash
set -a; . /etc/kulakin/env; set +a
export NODE_ENV=production
cd /opt/kulakin/current
exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000
SH
chown kulakin:kulakin /opt/kulakin/run.sh; chmod 750 /opt/kulakin/run.sh
sudo -iu kulakin bash -euo pipefail <<SH
cd $R
npm ci --no-audit --no-fund >/tmp/kulakin-ci.log 2>&1 || { tail -20 /tmp/kulakin-ci.log; exit 1; }
set -a; . /etc/kulakin/env; set +a
npx drizzle-kit migrate >/tmp/kulakin-migrate.log 2>&1 || { tail -5 /tmp/kulakin-migrate.log; exit 1; }
npm run build >/tmp/kulakin-build.log 2>&1 || { tail -30 /tmp/kulakin-build.log; exit 1; }
ln -sfn $R /opt/kulakin/current
pm2 delete kulakin >/dev/null 2>&1 || true
pm2 start /opt/kulakin/run.sh --name kulakin --interpreter bash >/dev/null
pm2 save >/dev/null
SH
pm2 startup systemd -u kulakin --hp /home/kulakin >/dev/null
sleep 5
curl -s -o /dev/null -w 'app %{http_code}\n' http://127.0.0.1:3000/
echo SELESAI_DEPLOY
