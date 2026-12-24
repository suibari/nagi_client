#!/usr/bin/env bash
# Zorinの ~/services/nagi-og を指定ブランチの最新にして、OGサービスを作り直す（og/README.md）。
# 使い方: update.sh [ブランチ（既定 main）] [--if-changed]
#   --if-changed: 手元が最新なら何もしない（nagi-og-update.timer から呼ぶ）
set -euo pipefail
branch="${1:-main}"
if_changed="${2:-}"
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"
git fetch --quiet origin "$branch"
target="$(git rev-parse "origin/$branch")"
if [[ "$if_changed" == "--if-changed" && "$(git rev-parse HEAD)" == "$target" && -f og/dist/og/main.js ]]; then
  exit 0
fi
git checkout --quiet --detach "$target"
npm ci --no-audit --no-fund --ignore-scripts
npm ci --prefix og --no-audit --no-fund
npm run --prefix og build
systemctl --user restart nagi-og
sleep 2
curl -fsS http://127.0.0.1:8790/healthz >/dev/null
echo "nagi-og updated to $(git rev-parse --short HEAD)"
