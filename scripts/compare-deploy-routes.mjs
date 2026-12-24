// 2つの配信先（例：Vercel の本番と Cloudflare の nagi-dev）で、同じパスの応答を突き合わせる（#532）。
//   node scripts/compare-deploy-routes.mjs <基準の URL> <比べる URL> [パスの一覧のファイル]
//   例）node scripts/compare-deploy-routes.mjs https://nagi.suibari.com https://nagi-dev.suibari.com
// 状態・転送先・主なヘッダーを比べ、違うものだけを並べる。リダイレクトはたどらない。
// 違いがあっても失敗にはしない（ホストの違いで当然ずれるものがあるため）。読んで判断する。
import { readFileSync } from 'node:fs';

const [base, other, listFile] = process.argv.slice(2);
if (!base || !other) {
	console.error('usage: compare-deploy-routes.mjs <base-url> <other-url> [paths-file]');
	process.exit(2);
}
const DEFAULT_PATHS = [
	'/',
	'/about',
	'/about.html',
	'/feed',
	'/settings/profile',
	'/settings/about',
	'/advent?day=3',
	'/hatsunagi',
	'/channels/foo',
	'/news',
	'/news/day/2026-12-01',
	'/compose',
	'/share-target',
	'/terms',
	'/client-metadata.json',
	'/robots.txt',
	'/sitemap.xml',
	'/_app/immutable/entry/missing-deadbeef.js',
	'/no-such-page',
	'/api/no-such-function',
	'/api/profile-card',
];
const paths = listFile ? readFileSync(listFile, 'utf8').trim().split('\n') : DEFAULT_PATHS;
const KEYS = [
	'content-type',
	'cache-control',
	'x-robots-tag',
	'location',
	'x-frame-options',
	'referrer-policy',
	'x-content-type-options',
];
const strip = (value, origin) =>
	value.replace(/;\s*charset=utf-8/i, '').replaceAll(new URL(origin).origin, '');

let same = 0;
for (const path of paths) {
	const responses = await Promise.all(
		[base, other].map((origin) =>
			fetch(origin.replace(/\/$/, '') + path, {
				redirect: 'manual',
				headers: { 'user-agent': 'nagi-deploy-compare/1.0' },
			}),
		),
	);
	const diffs = [];
	if (responses[0].status !== responses[1].status) {
		diffs.push(`status ${responses[0].status} | ${responses[1].status}`);
	}
	for (const key of KEYS) {
		const [a, b] = responses.map((r, i) => strip(r.headers.get(key) ?? '-', [base, other][i]));
		if (a !== b) diffs.push(`${key}: ${a} | ${b}`);
	}
	await Promise.all(responses.map((r) => r.arrayBuffer()));
	if (diffs.length) console.log(`✗ ${path}\n    ${diffs.join('\n    ')}`);
	else {
		same += 1;
		console.log(`✓ ${path} ${responses[0].status}`);
	}
}
console.log(`\n${same}/${paths.length} が一致（左：${base}、右：${other}）`);
