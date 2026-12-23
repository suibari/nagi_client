// vercel.json の headers / redirects を Workers static assets の _headers / _redirects に写す（スパイク専用）。
// rewrites は _redirects の 200 に写さない：_redirects は実ファイルの有無にかかわらず先に効くため、
// Vercel の「ファイルが無いときだけ rewrite」と意味が変わる。rewrites は Worker 側（vercel-routes.ts）で扱う。
import { readFileSync, writeFileSync } from 'node:fs';
const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
const outDir = process.argv[2] ?? new URL('../../build/', import.meta.url).pathname;

const toPatterns = (source) => {
	if (source === '/(.*)') return ['/*'];
	const m = /^(.*)\/:[a-zA-Z]+\*$/.exec(source);
	if (m) return [m[1], `${m[1]}/*`]; // Vercel の :path* は空も含む
	return [source.replace('(.*)', '*')];
};
const blocks = new Map();
for (const rule of vercel.headers) {
	const host = rule.has?.find((h) => h.type === 'host')?.value;
	for (const p of toPatterns(rule.source)) {
		const key = host ? `https://${host}${p}` : p;
		const list = blocks.get(key) ?? [];
		for (const { key: k, value } of rule.headers) list.push(`  ${k}: ${value}`);
		blocks.set(key, list);
	}
}
const headers = [...blocks].map(([k, lines]) => `${k}\n${lines.join('\n')}`).join('\n');
writeFileSync(`${outDir}/_headers`, headers + '\n');
const redirects = vercel.redirects
	.map((r) => `${r.source} ${r.destination} ${r.permanent ? 308 : 307}`)
	.join('\n');
writeFileSync(`${outDir}/_redirects`, redirects + '\n');
console.log(
	`_headers: ${blocks.size} rules (limit 100), max line ${Math.max(...headers.split('\n').map((l) => l.length))} chars (limit 2000)`,
);
console.log(`_redirects: ${vercel.redirects.length} rules (limit 2000 static + 100 dynamic)`);
console.log(`rewrites handled in Worker: ${vercel.rewrites.length}`);
