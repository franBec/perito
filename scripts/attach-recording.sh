#!/usr/bin/env bash
set -euo pipefail

pr="${1:-}"
file="${2:-}"

if [[ -z "$pr" || -z "$file" ]]; then
  echo "usage: pnpm attach:recording <pr-number> <video>" >&2
  exit 1
fi

if [[ ! -f "$file" ]]; then
  echo "file not found: $file" >&2
  exit 1
fi

if gh pr comment --help 2>&1 | grep -q -- "--attach"; then
  gh pr comment "$pr" --body "Recording attached." --attach "$file"
  exit 0
fi

# nixpkgs gh may lag behind the --attach flag. Fall back to a pinned release.
version="2.106.0"
arch="$(uname -m)"
case "$arch" in
  x86_64) asset_arch="amd64" ;;
  aarch64 | arm64) asset_arch="arm64" ;;
  *)
    echo "unsupported architecture: $arch" >&2
    exit 1
    ;;
esac

cache="${XDG_CACHE_HOME:-$HOME/.cache}/perito/gh-$version"
bin="$cache/bin/gh"

if [[ ! -x "$bin" ]]; then
  mkdir -p "$cache/bin"
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT

  echo "Installed gh lacks --attach. Downloading gh $version..." >&2
  curl -fsSL -o "$tmp/gh.tar.gz" \
    "https://github.com/cli/cli/releases/download/v${version}/gh_${version}_linux_${asset_arch}.tar.gz"
  tar -xzf "$tmp/gh.tar.gz" -C "$tmp" --strip-components=1
  cp "$tmp/bin/gh" "$bin"
  chmod +x "$bin"
fi

GH_TOKEN="$(gh auth token)" "$bin" pr comment "$pr" \
  --body "Recording attached." \
  --attach "$file"
