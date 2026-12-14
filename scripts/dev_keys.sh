#!/usr/bin/env bash
# Create the local JWT signing key once (git-ignored). Never used outside development.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KEY="$ROOT/.secrets/jwt_private.pem"

if [[ -f "$KEY" ]]; then
  echo "exists: $KEY"
  exit 0
fi
mkdir -p "$ROOT/.secrets"
chmod 700 "$ROOT/.secrets"
(cd "$ROOT/backend" && .venv/bin/python -c \
  'from app.security.tokens import generate_private_key_pem; print(generate_private_key_pem(), end="")' \
  > "$KEY")
chmod 600 "$KEY"
echo "created: $KEY"
