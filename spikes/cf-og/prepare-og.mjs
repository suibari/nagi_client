// @vercel/og 1.0.1 の edge 版を workerd で読めるように写して直す（スパイク専用）。
// - トップレベルの fetch(new URL('./Geist-Regular.ttf', import.meta.url)) は workerd のグローバルスコープで
//   許されない（I/O 禁止）ため、TTF を Data モジュールとして import し、初回描画時に使う。
// - process.env.NODE_ENV は workerd（nodejs_compat なし）に無いので false に置き換える。
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const src = new URL('../../node_modules/@vercel/og/dist/', import.meta.url);
const out = new URL('./vendor/og/', import.meta.url);
let code = readFileSync(new URL('index.edge.js', src), 'utf8');
const before = code.length;
code = code.replace(
	/var fallbackFont = fetch\(\s*new URL\("\.\/Geist-Regular\.ttf", import\.meta\.url\)\s*\)\.then\(\(res\) => res\.arrayBuffer\(\)\);/,
	'import geistFont from "./Geist-Regular.ttf";\nvar fallbackFont = Promise.resolve(geistFont);',
);
code = code.replace('process.env.NODE_ENV === "development"', 'false');
if (code.length === before) throw new Error('patch did not apply');
writeFileSync(new URL('index.js', out), code);
for (const f of ['resvg.wasm', 'yoga.wasm', 'Geist-Regular.ttf'])
	copyFileSync(new URL(f, src), new URL(f, out));
console.log('patched @vercel/og edge build →', out.pathname);
