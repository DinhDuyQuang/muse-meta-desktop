#!/bin/sh
set -e

if ! id -u muse-host >/dev/null 2>&1; then
  useradd --system --home-dir /var/lib/muse-host --shell /usr/sbin/nologin muse-host
fi

mkdir -p /var/lib/muse-host
chown -R muse-host:muse-host /var/lib/muse-host
chmod 0700 /var/lib/muse-host

cat >/usr/lib/muse-host/muse-host-bin <<'EOF'
#!/bin/sh
exec /usr/bin/node /usr/lib/muse-host/index.js "$@"
EOF
chmod 0755 /usr/lib/muse-host/muse-host-bin

if [ -f /var/lib/muse-host/secrets.json ]; then
  chmod 0600 /var/lib/muse-host/secrets.json
fi

if command -v systemctl >/dev/null 2>&1; then
  systemctl daemon-reload || true
fi
