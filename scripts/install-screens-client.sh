#!/bin/sh
# Set up `smashy-screenshots` on another machine, over ssh from the panel host: a fresh screenshot token named after
# the machine (replacing its old one), the script in ~/.local/bin, and ~/.local/bin on the PATH of non-interactive
# zsh and login shells. The token goes straight into the machine's ~/.config/smashy-control/screens.json (mode 600)
# and is never printed. Run again to update the script or replace a lost token.
#
#   scripts/install-screens-client.sh macbook-air [token-name]
set -eu
[ $# -ge 1 ] && [ $# -le 2 ] || { echo "usage: $0 SSH_HOST [TOKEN_NAME]" >&2; exit 2; }
host=$1; name=${2:-$1}
here=$(cd "$(dirname "$0")" && pwd)
deployment=$here/../deployment.json
container=project-admin-$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["service_uuid"])' "$deployment")
url=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["url"])' "$deployment")
ssh() { command ssh -o BatchMode=yes "$@"; }

ssh "$host" 'mkdir -p ~/.local/lib/smashy-control/scripts ~/.local/bin ~/.config/smashy-control && chmod 700 ~/.config/smashy-control'
command scp -q -o BatchMode=yes "$here/attach-screenshots.py" "$host:.local/lib/smashy-control/scripts/attach-screenshots.py"
ssh "$host" 'chmod 755 ~/.local/lib/smashy-control/scripts/attach-screenshots.py && ln -sf ~/.local/lib/smashy-control/scripts/attach-screenshots.py ~/.local/bin/smashy-screenshots'

token=$(docker exec "$container" /app/bin/project-admin --screens-token "$name" | tail -n 1)
case $token in sms_*) ;; *) echo "The panel did not create a token for $name." >&2; exit 1 ;; esac
printf '{"url": "%s", "token": "%s"}\n' "$url" "$token" | ssh "$host" 'umask 077 && f=~/.config/smashy-control/screens.json && cat > "$f.tmp" && chmod 600 "$f.tmp" && mv "$f.tmp" "$f"'
unset token

# Agents run commands in non-interactive shells, which read ~/.zshenv (zsh) but not ~/.zshrc.
ssh "$host" 'line="case \":\$PATH:\" in *\":\$HOME/.local/bin:\"*) ;; *) export PATH=\"\$HOME/.local/bin:\$PATH\" ;; esac"
for rc in ~/.zshenv ~/.profile; do
  grep -qs "smashy-screenshots" "$rc" || printf "\n# ~/.local/bin (smashy-screenshots) for non-interactive shells too\n%s\n" "$line" >> "$rc"
done'
ssh "$host" 'smashy-screenshots --check'
