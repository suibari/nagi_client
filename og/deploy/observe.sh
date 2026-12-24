#!/usr/bin/env bash
# OGサービスの直近の結果を数える（og/README.md の観察）。使い方: observe.sh [期間（既定 24h）]
set -euo pipefail
since="${1:-24h}"
journalctl --user -u nagi-og --since "-$since" -o cat \
  | grep '^{' \
  | node -e '
const lines = require("fs").readFileSync(0, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
const count = {};
const ms = [];
for (const l of lines) {
  const key = `${l.card} ${l.outcome} ${l.status}`;
  count[key] = (count[key] ?? 0) + 1;
  if (l.renderMs !== undefined && l.status === 200) ms.push(l.renderMs);
}
ms.sort((a, b) => a - b);
const q = (p) => ms.length ? ms[Math.min(ms.length - 1, Math.floor(p * ms.length))] : "-";
console.log(`要求 ${lines.length} 件`);
for (const [k, n] of Object.entries(count).sort()) console.log(`  ${k}: ${n}`);
console.log(`描画（200）の時間 ms: p50 ${q(0.5)} / p90 ${q(0.9)} / max ${ms.at(-1) ?? "-"}`);
const perMinute = {};
for (const l of lines) perMinute[l.at.slice(0, 16)] = (perMinute[l.at.slice(0, 16)] ?? 0) + 1;
console.log(`1分あたりの最大 ${Math.max(0, ...Object.values(perMinute))} 件`);
'
