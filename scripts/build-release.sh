#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
#
# Builds the ready-to-use release archives into dist/.
#   ./scripts/build-release.sh [VERSION]
# VERSION defaults to the latest git tag (vX.Y.Z) or 0.0.0-dev.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

VERSION="${1:-}"
if [ -z "$VERSION" ]; then
    VERSION="$(git describe --tags --abbrev=0 2>/dev/null | sed 's/^v//' || true)"
fi
if [ -z "$VERSION" ]; then
    VERSION="0.0.0-dev"
fi

NAME="razer-battery-light-$VERSION"
DIST="$ROOT/dist"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

STAGE="$TMP/$NAME"
mkdir -p "$STAGE"
cp README.md LICENSE AGENTS.md "$STAGE/"
cp -r extension docs scripts "$STAGE/"
cp -r bin udev "$STAGE/"
chmod 0755 "$STAGE/bin/razer-hid" "$STAGE/scripts/install.sh" "$STAGE/scripts/uninstall.sh"
chmod 0644 "$STAGE/udev/80-razer-hid.rules"

mkdir -p "$DIST"
rm -f "$DIST/razer-battery-light-"*.tar.gz "$DIST/razer-battery-light-"*.zip
tar -C "$TMP" -czf "$DIST/$NAME.tar.gz" "$NAME"
cp "$DIST/$NAME.tar.gz" "$DIST/razer-battery-light.tar.gz"

if command -v zip >/dev/null 2>&1; then
    (cd "$TMP" && zip -qr "$DIST/$NAME.zip" "$NAME")
else
    python3 - "$TMP" "$NAME" "$DIST/$NAME.zip" <<'PY'
import os, sys, zipfile
tmp, name, out = sys.argv[1:4]
base = os.path.join(tmp, name)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk(base):
        for f in files:
            full = os.path.join(root, f)
            z.write(full, os.path.relpath(full, tmp))
PY
fi

echo "Built:"
ls -l "$DIST"/razer-battery-light-"$VERSION".tar.gz "$DIST"/razer-battery-light.tar.gz "$DIST"/razer-battery-light-"$VERSION".zip

if command -v dpkg-deb >/dev/null 2>&1; then
    "$SCRIPT_DIR/build-deb.sh" "$VERSION"
else
    echo "NOTE: dpkg-deb not found, skipping .deb package" >&2
fi
