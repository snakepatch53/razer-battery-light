#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
#
# Removes Razer Battery & Light. By default keeps ~/.config/razer-hid/config.json;
# pass --purge to delete the configuration too.
set -euo pipefail

UUID="razer-battery@local"
EXT_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"
HELPER_PATH="/usr/local/bin/razer-hid"
UDEV_RULE="/etc/udev/rules.d/80-razer-hid.rules"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/razer-hid"

PURGE=0
for arg in "$@"; do
    case "$arg" in
        --purge) PURGE=1 ;;
        -h|--help)
            echo "Usage: $0 [--purge]"
            exit 0
            ;;
        *) echo "Unknown option: $arg" >&2; exit 2 ;;
    esac
done

if [ "$(id -u)" -eq 0 ]; then
    echo "Please run this uninstaller as your normal desktop user (not root); it will ask for sudo when needed." >&2
    exit 1
fi

echo "==> Removing extension $EXT_DIR"
rm -rf "$EXT_DIR"

echo "==> Removing $UUID from enabled-extensions"
if command -v gsettings >/dev/null 2>&1; then
    python3 - "$UUID" <<'PY' || true
import ast, subprocess, sys
uuid = sys.argv[1]
try:
    out = subprocess.check_output(['gsettings', 'get', 'org.gnome.shell', 'enabled-extensions'], text=True)
    lst = ast.literal_eval(out.strip())
    if uuid in lst:
        lst.remove(uuid)
        value = '[' + ', '.join("'%s'" % x for x in lst) + ']'
        subprocess.check_call(['gsettings', 'set', 'org.gnome.shell', 'enabled-extensions', value])
        print('    removed')
except Exception as exc:
    print(f'    could not update enabled-extensions: {exc}')
PY
fi

echo "==> Removing helper and udev rule (sudo)"
sudo rm -f "$HELPER_PATH" "$UDEV_RULE"
sudo udevadm control --reload-rules || true

if [ "$PURGE" -eq 1 ]; then
    echo "==> Removing configuration $CONFIG_DIR"
    rm -rf "$CONFIG_DIR"
fi

echo
echo "Uninstalled. Log out and back in (or restart GNOME Shell) to finish."
[ "$PURGE" -eq 1 ] || echo "Configuration kept at $CONFIG_DIR (use --purge to remove it)."
