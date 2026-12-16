#!/bin/bash
# Builds Libbox.xcframework (sing-box libbox) for iOS from the pinned sing-box tag.
# Output: ios/Frameworks/Libbox.xcframework (gitignored, rebuilt in CI).
set -euo pipefail

SING_BOX_VERSION="${SING_BOX_VERSION:-1.11.0}"
GOBIN_REQUIRED_VERSION="v0.1.4"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEST="${1:-$REPO_ROOT/ios/Frameworks/Libbox.xcframework}"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

echo "==> Downloading sing-box v${SING_BOX_VERSION}"
curl -fsSL "https://codeload.github.com/SagerNet/sing-box/tar.gz/refs/tags/v${SING_BOX_VERSION}" -o "$WORK_DIR/sing-box.tar.gz"
tar -xzf "$WORK_DIR/sing-box.tar.gz" -C "$WORK_DIR"
SRC="$WORK_DIR/sing-box-${SING_BOX_VERSION}"

echo "==> Installing gomobile/gobind ${GOBIN_REQUIRED_VERSION}"
(cd "$SRC" && go install github.com/sagernet/gomobile/cmd/gomobile@"${GOBIN_REQUIRED_VERSION}" && go install github.com/sagernet/gomobile/cmd/gobind@"${GOBIN_REQUIRED_VERSION}")
export PATH="$(go env GOPATH)/bin:$PATH"
gomobile version

echo "==> Building Libbox.xcframework (iOS, this takes a while)"
(cd "$SRC" && go run ./cmd/internal/build_libbox -target apple -platform ios)

echo "==> Installing to $DEST"
rm -rf "$DEST"
mkdir -p "$(dirname "$DEST")"
mv "$SRC/Libbox.xcframework" "$DEST"
du -sh "$DEST"
echo "Done."
