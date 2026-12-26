#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
#
# Quick, idempotent installer for Razer Battery & Light.
# Run as your normal desktop user from the repository or extracted release:
#   ./scripts/install.sh
# It uses sudo only for /usr/local/bin/razer-hid and the udev rule.
set -euo pipefail

UUID="razer-battery@local"
EXT_ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"
EXT_DIR="$EXT_ROOT/$UUID"
HELPER_PATH="/usr/local/bin/razer-hid"
UDEV_RULE="/etc/udev/rules.d/80-razer-hid.rules"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/razer-hid"
CONFIG_PATH="$CONFIG_DIR/config.json"

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"

if [ "$(id -u)" -eq 0 ]; then
    echo "Please run this installer as your normal desktop user (not root); it will ask for sudo when needed." >&2
    exit 1
fi

for f in "extension/metadata.json" "extension/extension.js" "extension/stylesheet.css" \
         "bin/razer-hid" "udev/80-razer-hid.rules"; do
    if [ ! -f "$ROOT/$f" ]; then
        echo "ERROR: missing $ROOT/$f (run this script from the repository or extracted release)" >&2
        exit 1
    fi
done

if ! command -v python3 >/dev/null 2>&1; then
    echo "ERROR: python3 is required." >&2
    exit 1
fi

if command -v gnome-shell >/dev/null 2>&1; then
    SHELL_VERSION="$(gnome-shell --version 2>/dev/null | awk '{print $3}')"
    SHELL_MAJOR="${SHELL_VERSION%%.*}"
    if [ -n "${SHELL_MAJOR:-}" ] && [ "$SHELL_MAJOR" -lt 45 ] 2>/dev/null; then
        echo "WARNING: GNOME Shell $SHELL_VERSION detected; this extension targets GNOME 45-50." >&2
    fi
else
    echo "WARNING: gnome-shell not found in PATH; installing files anyway." >&2
fi

if ! python3 -c 'import gi; gi.require_version("Gio", "2.0")' >/dev/null 2>&1; then
    echo "NOTE: python3-gi / Gio not available: USB mice will work, Bluetooth support will be disabled." >&2
fi

echo "==> Installing GNOME Shell extension into $EXT_DIR"
mkdir -p "$EXT_DIR"
install -m 0644 "$ROOT/extension/metadata.json" "$EXT_DIR/metadata.json"
install -m 0644 "$ROOT/extension/extension.js" "$EXT_DIR/extension.js"
install -m 0644 "$ROOT/extension/stylesheet.css" "$EXT_DIR/stylesheet.css"

echo "==> Installing helper $HELPER_PATH and udev rule $UDEV_RULE (sudo)"
if [ -f "$HELPER_PATH" ] && cmp -s "$ROOT/bin/razer-hid" "$HELPER_PATH" \
   && [ -f "$UDEV_RULE" ] && cmp -s "$ROOT/udev/80-razer-hid.rules" "$UDEV_RULE"; then
    echo "    already up to date"
else
    sudo install -m 0755 -o root -g root "$ROOT/bin/razer-hid" "$HELPER_PATH"
    sudo install -m 0644 -o root -g root "$ROOT/udev/80-razer-hid.rules" "$UDEV_RULE"
    sudo udevadm control --reload-rules
    # Re-apply permissions to already-connected Razer devices.
    sudo sh -c '
        for h in /sys/class/hidraw/hidraw*; do
            u="$(cat "$h/device/uevent" 2>/dev/null || true)"
            case "$u" in
                *0003:00001532:*|*0003:0000068e:*) udevadm trigger --action=change "$h" ;;
            esac
        done
        for e in /sys/class/input/event*; do
            n="$(cat "$e/device/name" 2>/dev/null || true)"
            case "$n" in
                *Razer*|*razer*) udevadm trigger --action=change "$e" ;;
            esac
        done
    ' || true
fi

echo "==> Writing default config (if missing): $CONFIG_PATH"
mkdir -p "$CONFIG_DIR"
if [ ! -f "$CONFIG_PATH" ]; then
    cat > "$CONFIG_PATH" <<'JSON'
{
  "light": "off",
  "enforce_on_wake": true,
  "on_effect": "static",
  "on_color": [255, 255, 255],
  "on_brightness": 128,
  "refresh_seconds": 300,
  "low_battery_threshold": 20,
  "show_percent": true
}
JSON
else
    echo "    keeping existing config"
fi

echo "==> Enabling extension in GNOME"
python3 - "$UUID" <<'PY' || true
import ast, shutil, subprocess, sys
uuid = sys.argv[1]
if not shutil.which('gsettings'):
    print('    gsettings not found; enable the extension manually after logging in')
    raise SystemExit(0)
try:
    out = subprocess.check_output(['gsettings', 'get', 'org.gnome.shell', 'enabled-extensions'], text=True)
    lst = ast.literal_eval(out.strip())
except Exception as exc:
    print(f'    could not update enabled-extensions: {exc}')
    raise SystemExit(0)
if uuid not in lst:
    lst.append(uuid)
    value = '[' + ', '.join("'%s'" % x for x in lst) + ']'
    subprocess.check_call(['gsettings', 'set', 'org.gnome.shell', 'enabled-extensions', value])
    print('    added to org.gnome.shell enabled-extensions')
else:
    print('    already enabled')
PY

echo
echo "Installed."
echo "  * Log out and log back in (required on Wayland) so GNOME Shell loads the extension."
echo "  * Then look for the mouse+battery indicator in the top bar, next to Quick Settings."
echo "  * CLI check:            razer-hid state"
echo "  * Logs if something fails: journalctl --user -b -o cat | grep -i razer"
