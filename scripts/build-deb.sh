#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
#
# Builds the Debian/Ubuntu package into dist/.
#   ./scripts/build-deb.sh [VERSION]
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

if ! command -v dpkg-deb >/dev/null 2>&1; then
    echo "ERROR: dpkg-deb is required (install dpkg-dev / dpkg)." >&2
    exit 1
fi

VERSION="${1:-}"
if [ -z "$VERSION" ]; then
    VERSION="$(git describe --tags --abbrev=0 2>/dev/null | sed 's/^v//' || true)"
fi
if [ -z "$VERSION" ]; then
    VERSION="0.0.0-dev"
fi

NAME="razer-battery-light"
ARCH="all"
DIST="$ROOT/dist"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

STAGE="$TMP/${NAME}_${VERSION}_${ARCH}"
EXT_DEST="$STAGE/usr/share/gnome-shell/extensions/razer-battery@local"
DOC_DEST="$STAGE/usr/share/doc/$NAME"

mkdir -p "$STAGE/DEBIAN" "$STAGE/usr/bin" "$STAGE/usr/lib/udev/rules.d" "$EXT_DEST" "$DOC_DEST"

install -m 0644 extension/metadata.json extension/extension.js extension/stylesheet.css "$EXT_DEST/"
install -m 0755 bin/razer-hid "$STAGE/usr/bin/razer-hid"
install -m 0644 udev/80-razer-hid.rules "$STAGE/usr/lib/udev/rules.d/80-razer-hid.rules"
install -m 0644 README.md LICENSE "$DOC_DEST/"
install -m 0644 packaging/deb/copyright "$DOC_DEST/copyright"

sed "s/@VERSION@/$VERSION/g" packaging/deb/control.in > "$STAGE/DEBIAN/control"
install -m 0755 packaging/deb/postinst "$STAGE/DEBIAN/postinst"
install -m 0755 packaging/deb/postrm "$STAGE/DEBIAN/postrm"

find "$STAGE" -type d -exec chmod 0755 {} +

(cd "$STAGE" && find usr -type f -print0 | sort -z | xargs -0 md5sum > DEBIAN/md5sums)

mkdir -p "$DIST"
rm -f "$DIST/${NAME}_"*"_${ARCH}.deb"
dpkg-deb --root-owner-group --build "$STAGE" "$DIST/${NAME}_${VERSION}_${ARCH}.deb"

echo "Built:"
ls -l "$DIST/${NAME}_${VERSION}_${ARCH}.deb"
