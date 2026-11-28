#!/bin/sh
set -eu

node scripts/migrate.mjs

if [ "${SEED_DEMO:-true}" = "true" ]; then
  node scripts/seed.mjs
fi

exec node server.js
