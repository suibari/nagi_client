#!/usr/bin/env bash
# Nagi用のTranquil画面を作る。使い方は README.md を参照。
set -euo pipefail

# 版を上げるときは、TAG と COMMIT を一緒に変え、patches/ が当たることを確かめる。
TAG=v0.10.0
COMMIT=fbfaf64198c9a5d404d99098091a2fac1778ad52
REPOSITORY=https://tangled.org/tranquil.farm/tranquil-pds

here=$(cd "$(dirname "$0")" && pwd)
out=${1:-"$here/dist"}
source=${TRANQUIL_SOURCE:-$REPOSITORY}

if [ -e "$out" ]; then
	echo "出力先がすでにあります: $out" >&2
	exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

git clone --quiet --depth 1 --branch "$TAG" "$source" "$work/tranquil"
actual=$(git -C "$work/tranquil" rev-parse HEAD)
if [ "$actual" != "$COMMIT" ]; then
	echo "取得したコミットが想定と違います: $actual" >&2
	exit 1
fi

git -C "$work/tranquil" apply "$here"/patches/*.patch
# 上書きする前に、client_name 以外が上流と同じかを確かめる。上流が項目を変えたら、ここで止まる。
node -e '
const fs = require("fs");
const util = require("util");
const [upstream, ours] = process.argv.slice(1).map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
delete upstream.client_name;
delete ours.client_name;
if (!util.isDeepStrictEqual(upstream, ours)) {
	console.error("oauth-client-metadata.json の client_name 以外が上流と違います");
	process.exit(1);
}
' "$work/tranquil/frontend/public/oauth-client-metadata.json" "$here/overlay/public/oauth-client-metadata.json"
cp -R "$here/overlay/." "$work/tranquil/frontend/"
cp "$here/../static/nagi_icon.png" "$work/tranquil/frontend/public/nagi_icon.png"
# 無ければ、サーバーはトップページにもアプリの画面を返す。
rm "$work/tranquil/frontend/public/homepage.html"

cd "$work/tranquil/frontend"
pnpm install --frozen-lockfile
pnpm check
pnpm test:run
pnpm build

mkdir -p "$(dirname "$out")"
cp -R dist "$out"
echo "できました: $out"
