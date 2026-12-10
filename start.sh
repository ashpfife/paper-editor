#!/bin/sh
# Starts Paper Editor (Linux, or any terminal). Keep it running while you write.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Paper Editor needs Node.js 22 or newer: https://nodejs.org" >&2
  exit 1
fi
exec node scripts/start.mjs
