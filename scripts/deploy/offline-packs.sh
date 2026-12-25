#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Pokelocke contributors
#
# SPDX-License-Identifier: AGPL-3.0-only

# Add the download for offline play to a finished build. The build server has no ffmpeg, so it is fetched from npm,
# always in the same version: another one could change every music file, and phones would download them all again.

set -euo pipefail

VERSION=4.1.0
SHA512=Y5BWhGLU/WpQjOArNIgXD3z5mxxdV8c41C+U15nsE5yF8tVcdCGet5zPs5Zy3Ta6bU7haGpIzryutqCGQA/W8A==

temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT

curl -fsSL -o "$temp/ffmpeg.tgz" "https://registry.npmjs.org/@ffmpeg-installer/linux-x64/-/linux-x64-$VERSION.tgz"
if [ "$(openssl dgst -sha512 -binary "$temp/ffmpeg.tgz" | base64 -w0)" != "$SHA512" ]; then
  echo "The download of ffmpeg is not the expected file." >&2
  exit 1
fi
tar -xzf "$temp/ffmpeg.tgz" -C "$temp" package/ffmpeg

node scripts/deploy/offline-packs.js "$temp/package/ffmpeg" "${1:-dist}"
