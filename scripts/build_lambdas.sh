#!/usr/bin/env bash
# Build the two Lambda deployment packages into build/.
#
# Dependencies are installed for the *Lambda* platform, not for this laptop: the python3.12
# runtime runs on Amazon Linux 2023 (x86_64, glibc 2.34), so any manylinux wheel built for
# glibc <= 2.28 is compatible. Versions come from the pinned lock files.
# boto3 is not bundled: the Lambda Python runtime already provides it.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD="$ROOT/build"
TARGET=(--python-platform x86_64-manylinux_2_28 --python-version 3.12 --only-binary :all:)

build() {
  local name=$1 lock=$2
  shift 2
  local dir="$BUILD/$name"
  rm -rf "$dir" "$BUILD/$name.zip"
  mkdir -p "$dir"
  uv pip install --quiet --target "$dir" "${TARGET[@]}" -r "$lock"
  for src in "$@"; do cp -r "$src" "$dir/"; done
  find "$dir" -type d -name '__pycache__' -prune -exec rm -rf {} +
  find "$dir" -type d -name '*.dist-info' -prune -exec rm -rf {} +
  python3 "$ROOT/scripts/package_zip.py" "$dir" "$BUILD/$name.zip"
}

build api "$ROOT/backend/requirements.lock" "$ROOT/backend/app" "$ROOT/backend/lambda_api.py"
build processor "$ROOT/processor/requirements.lock" "$ROOT/processor/processor"

ls -lh "$BUILD"/*.zip
