// vercel.json の headers・redirects を、静的アセット用の _headers・_redirects に写す（SEO-05）。
// rewrites は _redirects の 200 に写さない。_redirects は実ファイルの有無にかかわらず先に効き、
// Vercel の「ファイルが無いときだけ rewrite」と意味が変わるため、Worker（routes.ts）で扱う。
// 使い方: node worker/gen-assets-config.mjs <ビルドの出力先（既定 build）>
import { readFileSync, writeFileSync } from 'node:fs';

const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const outDir = process.argv[2] ?? new URL('../build/', import.meta.url).pathname;
const HEADER_RULE_LIMIT = 100;

/** Vercel の source を _headers・_redirects のパターンにする。`:x*` は空も含むので2つにする。 */
export function toPatterns(source) {
	if (source === '/(.*)') return ['/*'];
	const splat = /^(.*)\/:[a-zA-Z]+\*$/.exec(source);
	if (splat) return [splat[1], `${splat[1]}/*`];
	return [source.replace('(.*)', '*')];
}

const blocks = new Map();
for (const rule of vercel.headers) {
	if ((rule.has ?? []).some((condition) => condition.type !== 'host')) {
		throw new Error(`unsupported header condition in ${rule.source}`);
	}
	const host = rule.has?.find((condition) => condition.type === 'host')?.value;
	for (const pattern of toPatterns(rule.source)) {
		const key = host ? `https://${host}${pattern}` : pattern;
		const lines = blocks.get(key) ?? [];
		for (const { key: name, value } of rule.headers) lines.push(`  ${name}: ${value}`);
		blocks.set(key, lines);
	}
}
if (blocks.size > HEADER_RULE_LIMIT) {
	throw new Error(`_headers has ${blocks.size} rules (limit ${HEADER_RULE_LIMIT})`);
}
const headers = [...blocks].map(([pattern, lines]) => `${pattern}\n${lines.join('\n')}`).join('\n');
writeFileSync(`${outDir}/_headers`, `${headers}\n`);

const redirects = vercel.redirects.flatMap((rule) =>
	toPatterns(rule.source)
		.slice(0, 1)
		.map((pattern) => `${pattern} ${rule.destination} ${rule.permanent ? 308 : 307}`),
);
writeFileSync(`${outDir}/_redirects`, `${redirects.join('\n')}\n`);
console.log(`_headers: ${blocks.size} rules, _redirects: ${redirects.length} rules`);
