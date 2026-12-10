#!/bin/bash
# Double-click to start Paper Editor on a Mac. Keep the window open while you write.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Paper Editor needs Node.js, which isn't installed yet."
  echo "  Opening https://nodejs.org - install the LTS version, then open this file again."
  echo
  open https://nodejs.org/
  read -r -p "  Press Return to close." _
  exit 1
fi
node scripts/start.mjs || read -r -p "  Press Return to close." _
