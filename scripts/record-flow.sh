#!/usr/bin/env bash
set -euo pipefail

tag="${1:-}"

if [[ -z "$tag" ]]; then
  echo "usage: pnpm record:flow @flow:name" >&2
  exit 1
fi

mkdir -p artifacts
rm -rf test-results
pnpm exec bddgen
PW_VIDEO=on pnpm exec playwright test --grep "$tag"

video="$(find test-results -name 'video.webm' -print -quit)"

if [[ -z "$video" ]]; then
  echo "No video produced. Check the Playwright output." >&2
  exit 1
fi

safe_tag="$(printf '%s' "$tag" | sed -E 's/[^a-zA-Z0-9_-]+/_/g')"
output="artifacts/${safe_tag}.mp4"

ffmpeg -y -loglevel error -i "$video" \
  -c:v libx264 -pix_fmt yuv420p -crf 28 -preset slow -movflags +faststart \
  "$output"

echo "$output"
ls -lh "$output"
