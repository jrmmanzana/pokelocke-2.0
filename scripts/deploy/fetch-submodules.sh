#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Pokelocke contributors
#
# SPDX-License-Identifier: AGPL-3.0-only

# Download the assets and translations for a hosted build.
# They are too large to upload with the source, and the upload has no git history to find their versions in,
# so those are pinned here. Update them along with the submodules: `git submodule status`.

set -euo pipefail

ASSETS=dcb995ad78b738f82da5c9be2f4e771c5afe6368
LOCALES=67d6a0219e06cf800e2d0b159174361943c3cd78

fetch() {
  local name=$1 commit=$2
  # Never touch a real checkout
  if [ -n "$(ls -A "$name" 2>/dev/null)" ]; then
    echo "$name is already there, so it is left alone."
    return
  fi
  git init -q "$name"
  git -C "$name" fetch -q --depth 1 "https://github.com/pagefaultgames/pokerogue-$name.git" "$commit"
  git -C "$name" checkout -q FETCH_HEAD
}

fetch assets "$ASSETS" &
assets_job=$!
fetch locales "$LOCALES"
wait "$assets_job"
