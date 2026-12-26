# AI Agent Install Guide — Razer Battery & Light

This document is written for an AI coding agent that must install, verify, troubleshoot or
uninstall **Razer Battery & Light** on a Linux desktop running GNOME Shell (45–50, tested on
Ubuntu 26.04, GNOME 50.1, Wayland). Follow it literally; every command is idempotent.

## 0. What gets installed

| Source (in this repo / extracted release) | Destination | Owner / mode | Sudo? |
|---|---|---|---|
| `extension/metadata.json`, `extension/extension.js`, `extension/stylesheet.css` | `~/.local/share/gnome-shell/extensions/razer-battery@local/` | desktop user, `0644` | no |
| `bin/razer-hid` | `/usr/local/bin/razer-hid` | `root:root`, `0755` | **yes** |
| `udev/80-razer-hid.rules` | `/etc/udev/rules.d/80-razer-hid.rules` | `root:root`, `0644` | **yes** |
| — (created if missing) | `~/.config/razer-hid/config.json` | desktop user | no |

No kernel modules, no systemd services, no Secure Boot changes, no network access at runtime.
The only persistent process is `razer-hid watch`, a child of the GNOME Shell extension that exits
with it. The extension UUID is `razer-battery@local`.

## 1. Preconditions / preflight

Run as the desktop user (not root). Check:

```bash
id -un                                  # must be the desktop user
command -v gnome-shell && gnome-shell --version
command -v python3 && python3 --version
python3 -c 'import gi; gi.require_version("Gio","2.0")' >/dev/null 2>&1 && echo "bt-ok" || echo "bt-unavailable"
command -v gsettings && gsettings get org.gnome.shell enabled-extensions
echo "XDG_SESSION_TYPE=$XDG_SESSION_TYPE"
```

Rules:

- If `gnome-shell` major version < 45, stop and tell the user this extension targets GNOME 45–50.
- If `python3-gi` (`import gi`) is missing: installation can continue; USB works, Bluetooth is disabled.
  Optionally install `python3-gi` (Debian/Ubuntu) if the user agrees.
- If `/usr/local/bin/razer-hid` or the udev rule already exist, the installer updates them only when
  their content differs (it uses `cmp`). Re-running is safe.
- `sudo` is needed only for step 2. If sudo needs a password, run the commands interactively or ask
  the user for it; never store or echo the password.

## 2. Install (recommended: the script)

From the repository root or extracted release directory:

```bash
chmod +x scripts/install.sh scripts/uninstall.sh 2>/dev/null || true
./scripts/install.sh
```

The script performs steps 2a–2e below. If you prefer to run them by hand, do exactly this:

```bash
# 2a. extension (user)
UUID=razer-battery@local
EXT="$HOME/.local/share/gnome-shell/extensions/$UUID"
mkdir -p "$EXT"
install -m 0644 extension/metadata.json "$EXT/metadata.json"
install -m 0644 extension/extension.js "$EXT/extension.js"
install -m 0644 extension/stylesheet.css "$EXT/stylesheet.css"

# 2b. helper + udev rule (sudo)
sudo install -m 0755 -o root -g root bin/razer-hid /usr/local/bin/razer-hid
sudo install -m 0644 -o root -g root udev/80-razer-hid.rules /etc/udev/rules.d/80-razer-hid.rules
sudo udevadm control --reload-rules
sudo sh -c '
  for h in /sys/class/hidraw/hidraw*; do
    u="$(cat "$h/device/uevent" 2>/dev/null || true)"
    case "$u" in *0003:00001532:*|*0003:0000068e:*) udevadm trigger --action=change "$h" ;; esac
  done
  for e in /sys/class/input/event*; do
    n="$(cat "$e/device/name" 2>/dev/null || true)"
    case "$n" in *Razer*|*razer*) udevadm trigger --action=change "$e" ;; esac
  done
'

# 2c. default config (user) — skip if the file already exists
mkdir -p "$HOME/.config/razer-hid"
[ -f "$HOME/.config/razer-hid/config.json" ] || cat > "$HOME/.config/razer-hid/config.json" <<'JSON'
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

# 2d. enable in GNOME (user)
python3 - <<'PY'
import ast, subprocess
uuid = "razer-battery@local"
out = subprocess.check_output(["gsettings", "get", "org.gnome.shell", "enabled-extensions"], text=True)
lst = ast.literal_eval(out.strip())
if uuid not in lst:
    lst.append(uuid)
    subprocess.check_call(["gsettings", "set", "org.gnome.shell", "enabled-extensions",
                           "[" + ", ".join("'%s'" % x for x in lst) + "]"])
print("enabled-extensions updated")
PY
gnome-extensions enable "$UUID" 2>/dev/null || true
```

### 2f. Alternative: Debian/Ubuntu package (`.deb`)

Release assets also include `razer-battery-light_<version>_all.deb`. Install with:

```bash
sudo apt install ./razer-battery-light_<version>_all.deb
```

This installs the extension system-wide in `/usr/share/gnome-shell/extensions/razer-battery@local/`,
the helper in `/usr/bin/razer-hid`, the udev rule in `/usr/lib/udev/rules.d/80-razer-hid.rules`, and
docs/copyright in `/usr/share/doc/razer-battery-light/`. `postinst` reloads udev and tries to enable
the extension for `SUDO_USER` (if a user session bus exists); otherwise tell the user to run
`gnome-extensions enable razer-battery@local`. Verification is identical to section 3 (the extension
resolves the helper in `/usr/bin` first). Do not mix the `.deb` and script installs for the same
user: remove one first (`sudo apt remove razer-battery-light` or `./scripts/uninstall.sh`). The config
file `~/.config/razer-hid/config.json` is not created by the package; defaults apply until the user
changes a setting in the menu.

## 3. Verification

Run these checks and compare:

```bash
# files in place
ls -l ~/.local/share/gnome-shell/extensions/razer-battery@local/{metadata.json,extension.js,stylesheet.css}
ls -l /usr/local/bin/razer-hid /etc/udev/rules.d/80-razer-hid.rules
# udev permissions on connected Razer nodes (must be root plugdev 0660)
ls -l /dev/hidraw* 2>/dev/null | head
# helper works as the desktop user (no sudo)
razer-hid present     # expected: 1 if a Razer mouse is connected, else 0
razer-hid state       # expected: JSON with "battery" (int or null), "light", "name", "transport"
razer-hid battery     # expected: e.g. "75 %" (or "—" if the mouse is off/asleep)
# extension registered and enabled in GSettings
gsettings get org.gnome.shell enabled-extensions | grep -o "razer-battery@local"
```

Expected `razer-hid state` example (USB):

```json
{"battery": 75, "light": "off", "effect": 0, "brightness": 0, "transport": "usb", "name": "Razer Basilisk V3 X HyperSpeed"}
```

- `gnome-extensions info razer-battery@local` may still print `State: ERROR` or not list the
  extension until the user re-logs in if it was just copied while the shell was running.
  Do **not** try to restart GNOME Shell on Wayland.
- **Tell the user to log out and log back in** (or reboot). This is mandatory on Wayland for the
  new extension to load. After re-login, `gnome-extensions info razer-battery@local` must show
  `Enabled: Yes` / `Activado: Sí` and state `ACTIVE` / `ACTIVADO`.
- Post-login error check: `journalctl --user -b -o cat | grep -i "razer"` must not contain
  `Extension razer-battery@local: Error:`.

## 4. Post-install behavior (for reporting to the user)

- Top bar shows a compact indicator `[mouse icon][battery icon] 75%` immediately left of Quick
  Settings. It always stays visible: when no Razer mouse/dongle is present (or Bluetooth is
  disconnected) it shows a dimmed mouse + offline icon instead of the percentage (checked every
  5 s) and the device-dependent menu actions are disabled until the mouse reconnects.
- Clicking opens a menu: **BATERÍA** (value, last update, refresh icon button, automatic refresh
  submenu, low-battery warning submenu, show-percent switch) and **LUZ DE LA RUEDA** (light switch,
  effect on wake, color, brightness, keep-on-wake switch).
- Config file: `~/.config/razer-hid/config.json` (see README for keys).
- CLI: `razer-hid battery|state|present|light off|light on`.
- Bluetooth: user must pair the mouse in GNOME Settings → Bluetooth first. When connected over
  Bluetooth, `razer-hid state` should report `"transport": "bt"`. If a USB dongle is also plugged,
  Bluetooth is preferred when connected. Lighting over Bluetooth uses the documented legacy Razer
  BLE protocol (Basilisk V3 X HyperSpeed); other Bluetooth models may report battery only.

## 5. Troubleshooting playbook

| Symptom | Check | Fix |
|---|---|---|
| Indicator does not appear after re-login | `gnome-extensions info razer-battery@local`; `journalctl --user -b -o cat \| grep -i razer` | Read the JS error. Common cause: extension edited for a different GNOME version. Restore repo files and re-run installer, re-login. |
| `razer-hid` says permission denied on `/dev/hidraw*` | `ls -l /dev/hidraw*` | Rule/permissions missing: reinstall udev rule (`sudo install …`), `udevadm control --reload-rules`, re-trigger change events, reconnect the dongle. Ensure user is in group `plugdev` (`id -nG`). |
| `razer-hid state` returns all nulls | `razer-hid present`, USB mode, Bluetooth pairing | Mouse off/asleep or switched to Bluetooth without pairing. Use 2.4 GHz dongle mode for a quick test. |
| Bluetooth mouse: battery shows, light does not change | model/protocol | Expected for models that use zone-based BLE lighting; only the legacy V3 X HyperSpeed BT protocol is implemented. |
| Light turns back on after mouse power-cycle | "Mantener al despertar" disabled in menu | Enable it (`enforce_on_wake: true`). Razer firmware does not persist lighting. |
| Indicator stays visible with a dongle plugged but mouse in BT/off | expected | Presence is per Razer device/dongle; value updates once the mouse answers. |
| Extension state ERROR after an update | journal | Remove the broken files and rerun `./scripts/install.sh`; if needed uninstall then install. |

Logs: `journalctl --user -b -o cat | grep -i -E 'razer|gnome-shell'`; helper logs also under
`journalctl -t razer-hid`.

## 6. Uninstall / rollback

```bash
./scripts/uninstall.sh            # keeps ~/.config/razer-hid/config.json
./scripts/uninstall.sh --purge    # also removes the config
```

Manual equivalent:

```bash
rm -rf ~/.local/share/gnome-shell/extensions/razer-battery@local
python3 - <<'PY'
import ast, subprocess
uuid = "razer-battery@local"
out = subprocess.check_output(["gsettings", "get", "org.gnome.shell", "enabled-extensions"], text=True)
lst = [x for x in ast.literal_eval(out.strip()) if x != uuid]
subprocess.check_call(["gsettings", "set", "org.gnome.shell", "enabled-extensions",
                       "[" + ", ".join("'%s'" % x for x in lst) + "]"])
PY
sudo rm -f /usr/local/bin/razer-hid /etc/udev/rules.d/80-razer-hid.rules
sudo udevadm control --reload-rules
rm -rf ~/.config/razer-hid   # optional
```

Then ask the user to log out and back in.

## 7. Constraints for agents

- Only touch the paths listed in section 0 (plus the config file when `--purge`).
- Do not disable Secure Boot, do not install kernel modules, do not create systemd services.
- Do not run GNOME Shell as root or attempt to restart the user session; ask the user to re-login.
- If something fails, report the exact failing command and the relevant `journalctl` lines.
