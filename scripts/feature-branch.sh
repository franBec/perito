#!/usr/bin/env bash
set -euo pipefail

slug="${1:-}"

if [[ -z "$slug" ]]; then
  echo "usage: pnpm feature:branch <slug>" >&2
  exit 1
fi

slug="$(printf '%s' "$slug" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//')"
branch="feature/$(date +%s)-${slug}"

git switch -c "$branch"
echo "$branch"
