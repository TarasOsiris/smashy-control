#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f deployment.json ] || { echo 'Configure deployment.json from deployment.example.json first.' >&2; exit 1; }
INSTALL_DIR="$HOME/.local/lib/smashy-control"
mkdir -p "$INSTALL_DIR/scripts" "$HOME/.config/systemd/user"
chmod 700 "$INSTALL_DIR"
cp scripts/maintenance.py scripts/restore.py scripts/attach-screenshots.py "$INSTALL_DIR/scripts/"
install -m 600 deployment.json "$INSTALL_DIR/deployment.json"
# Agents attach commit screenshots with `smashy-screenshots` from any app repository.
mkdir -p "$HOME/.local/bin"
ln -sf "$INSTALL_DIR/scripts/attach-screenshots.py" "$HOME/.local/bin/smashy-screenshots"
chmod 755 "$INSTALL_DIR/scripts/attach-screenshots.py"
cat > "$HOME/.config/systemd/user/smashy-control-maintenance.service" <<SERVICE
[Unit]
Description=Smashy Control deployer, metrics collector, encrypted backup uploader and app log importer
[Service]
Type=oneshot
ExecStart=/usr/bin/python3 $INSTALL_DIR/scripts/maintenance.py
Environment="PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
TimeoutStartSec=15min
UMask=0077
SERVICE
cat > "$HOME/.config/systemd/user/smashy-control-maintenance.timer" <<'TIMER'
[Unit]
Description=Maintain Smashy Control every two minutes
[Timer]
OnBootSec=60
OnCalendar=*:0/2
Persistent=true
RandomizedDelaySec=5
[Install]
WantedBy=timers.target
TIMER
# The AI runner writes the customer analyses the panel queues, with Codex and the ChatGPT login of this account.
CODEX_BIN="$(command -v codex || true)"
cat > "$HOME/.config/systemd/user/smashy-control-ai.service" <<SERVICE
[Unit]
Description=Smashy Control AI runner: Codex writes the customer analyses the panel queues
[Service]
Type=simple
ExecStart=/usr/bin/python3 $INSTALL_DIR/scripts/maintenance.py ai-runner
Environment="PATH=${CODEX_BIN:+$(dirname "$CODEX_BIN"):}$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
Environment="CODEX_BIN=${CODEX_BIN:-codex}"
Restart=always
RestartSec=10
UMask=0077
[Install]
WantedBy=default.target
SERVICE
systemctl --user daemon-reload
systemctl --user enable --now smashy-control-maintenance.timer
systemctl --user enable smashy-control-ai.service
systemctl --user restart smashy-control-ai.service
[ -n "$CODEX_BIN" ] || echo "Codex CLI not found: install it and run 'codex login', then run this installer again for AI analyses."
