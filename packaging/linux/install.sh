#!/usr/bin/env sh
# MAAYA Linux Installer (PREVIEW — not yet verified on clean Linux desktop)
set -eu

echo "MAAYA Linux Installer (PREVIEW)"
command -v node >/dev/null 2>&1 || { echo "Error: Node.js 22+ is required." >&2; exit 1; }

if [ -f SHA256SUMS ]; then
  sha256sum -c --ignore-missing SHA256SUMS
fi

npm ci --ignore-scripts
npm run build
node apps/cli/dist/index.js setup --model demo
echo "MAAYA (Linux preview) installed. Run: node apps/cli/dist/index.js run --provider demo --text 'scroll down'"
