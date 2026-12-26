# AGENTS.md

If you are an AI coding agent asked to install, verify, troubleshoot or uninstall
**Razer Battery & Light** on a Linux desktop with GNOME Shell, follow
[`docs/AI-INSTALL.md`](docs/AI-INSTALL.md) step by step.

For architecture, protocol details and development workflow, read
[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

Key facts:

- Human-facing docs (Spanish): [`README.md`](README.md).
- Install = copy `extension/` to `~/.local/share/gnome-shell/extensions/razer-battery@local/`,
  install `bin/razer-hid` to `/usr/local/bin/razer-hid` and `udev/80-razer-hid.rules`
  to `/etc/udev/rules.d/80-razer-hid.rules` (sudo for these two only), then enable
  the extension via `gsettings`/`gnome-extensions`. `scripts/install.sh` does all of it.
- GNOME on Wayland only loads new/changed extensions after the user logs out and back in.
- No systemd services, no kernel modules, no network access at runtime.
