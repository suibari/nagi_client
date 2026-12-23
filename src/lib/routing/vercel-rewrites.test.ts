// 静的ソース検査は Vitest の Node 環境で実行する。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SITEMAP_ROUTES } from '$lib/seo/sitemap';

/**
 * adapter-static は SPA を 200.html ひとつに畳む。Vercel はそれを自動で拾わないので、
 * 「アプリ専用ルートだけ vercel.json から 200.html へ流し、未知のURLは404にする」
 * （vite.config.ts）。つまり **ルートを足して rewrites に書き忘れると、そのURLは
 * 直リンクとリロードで 404 になる**。画面遷移では踏めないので、気づくのは公開後になる。
 * ここで routes ディレクトリと vercel.json を突き合わせて、その取りこぼしを止める。
 *
 * ルートは3種類ある。混ぜると検索インデックスが静かに壊れるので区別する。
 *
 * - `'all'`  … 実体のHTMLが必ず出る（`/about` など）。rewrite は不要
 * - `'entries'` … `entries()` が列挙した分だけHTMLが出る（`/news/[rkey]`）。
 *                 原則 rewrite 不要。未生成ブログだけ noindex を返す API へフォールバックする
 * - `false`  … 常に 200.html の殻。rewrite と noindex ヘッダの両方が要る
 */

const routesDir = new URL('../../routes/', import.meta.url);
const vercel = JSON.parse(
	readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8'),
) as {
	rewrites: { source: string; destination: string }[];
	headers: {
		source: string;
		has?: { type: string; value: string }[];
		headers: { key: string; value: string }[];
	}[];
};

type Prerender = 'all' | 'entries' | false;
type Route = { path: string; prerendered: Prerender; hasSeo: boolean };

/**
 * `/global` は中身がクローラ向けに描かれていないので、意図して seo を持たない
 * （= noindex のまま）。暗黙の穴にせず、名前で見えるようにしておく。
 */
const NO_SEO_ALLOWLIST = ['/global'];

function collectRoutes(dir = routesDir, path = ''): Route[] {
	const found: Route[] = [];
	const entries = readdirSync(dir, { withFileTypes: true });
	if (entries.some((e) => e.name === '+page.svelte')) {
		const config = entries.some((e) => e.name === '+page.ts')
			? readFileSync(new URL('+page.ts', dir), 'utf8')
			: '';
		const prerendered: Prerender = !/export const prerender = true/.test(config)
			? false
			: /export (async )?function entries/.test(config)
				? 'entries'
				: 'all';
		found.push({ path: path || '/', prerendered, hasSeo: /\bseo\b/.test(config) });
	}
	for (const entry of entries) {
		// グループ化ルート (group) はURLに現れない。
		if (!entry.isDirectory() || entry.name.startsWith('(')) continue;
		found.push(...collectRoutes(new URL(`${entry.name}/`, dir), `${path}/${entry.name}`));
	}
	return found;
}

/** SvelteKit の [param] を、パターン照合用の具体的なセグメントに置き換える。 */
const concrete = (route: string) => route.replace(/\[[^\]]+\]/g, 'x');

/**
 * Vercel の :param / :path* を正規表現にする。:path* は親パスそのものにも当たる。
 * `(?:` `(?!` などの正規表現のグループはそのまま使う。
 */
function matcher(source: string): RegExp {
	const pattern = source
		.replace(/\/:[A-Za-z0-9_]+\*/g, '(?:/[^/]+)*')
		.replace(/(?<!\?):[A-Za-z0-9_]+/g, '[^/]+');
	return new RegExp(`^${pattern}$`);
}

const routes = collectRoutes();
const shellRoutes = routes.filter((r) => r.prerendered === false);
const entryRoutes = routes.filter((r) => r.prerendered === 'entries');
const rewriteMatchers = vercel.rewrites.map((r) => matcher(r.source));
// 本番ホストに効く規則だけ。ホスト条件付きの規則は Preview 専用（SEO-16）。
const noindexMatchers = vercel.headers
	.filter((h) => !h.has)
	.filter((h) => h.headers.some((v) => v.key === 'X-Robots-Tag' && /noindex/.test(v.value)))
	.map((h) => matcher(h.source));

describe('vercel SPA rewrites', () => {
	it('finds the app routes to check', () => {
		// 走査そのものが壊れたときに、0件を「全部通った」と読み違えないようにする。
		expect(routes.length).toBeGreaterThan(30);
		expect(routes.map((r) => r.path)).toContain('/cards');
		expect(routes.find((r) => r.path === '/about')?.prerendered).toBe('all');
		expect(routes.find((r) => r.path === '/news/[rkey]')?.prerendered).toBe('entries');
	});

	it('routes every shell-only page to the SPA fallback', () => {
		const missing = shellRoutes
			.filter(({ path }) => !rewriteMatchers.some((m) => m.test(concrete(path))))
			.map((r) => r.path);
		expect(missing).toEqual([]);
	});

	it('points rewrites at clean URLs', () => {
		// cleanUrls が有効だと /200.html は /200 への308になり、rewrite 先に書くと404を返す。
		const htmlDestinations = vercel.rewrites
			.filter((r) => r.destination.startsWith('/') && /\.html(?:$|\?)/.test(r.destination))
			.map((r) => r.source);
		expect(htmlDestinations).toEqual([]);
	});

	it('keeps the SPA fallback out of the search index', () => {
		// 200.html は中身の無い殻。どのURLで拾われても同じものが見えるので、載せない。
		const indexable = shellRoutes
			.filter(({ path }) => !noindexMatchers.some((m) => m.test(concrete(path))))
			.map((r) => r.path);
		expect(indexable).toEqual([]);
	});

	it('keeps prerendered entries indexable and only permits the noindex blog fallback', () => {
		// Vercel は既存 HTML を rewrites より優先する。未生成ブログは直リンクを
		// 維持するため /api/spa へ送り、API の応答だけ noindex にする（api/_spa.test.ts）。
		// /200 への直接転送は索引可能な空ページになるため許可しない。
		// パス全体への noindex ヘッダも、生成済み記事を巻き込むので許可しない。
		for (const { path } of entryRoutes) {
			const url = concrete(path);
			expect(
				vercel.rewrites.filter((r) => matcher(r.source).test(url)),
				`${path} must only use an explicitly supported noindex fallback`,
			).toEqual(
				path === '/blog/[did]/[rkey]'
					? [{ source: '/blog/:did/:rkey', destination: '/api/spa?did=:did&rkey=:rkey&kind=blog' }]
					: [],
			);
			expect(
				noindexMatchers.filter((m) => m.test(url)),
				`${path} must not carry an X-Robots-Tag`,
			).toEqual([]);
		}
	});

	it('gives every prerendered route its own seo, or names it as an exception', () => {
		// seo を返さないページは layout が noindex を出す。プリレンダしたのに seo を
		// 付け忘れると、中身のあるHTMLを自分で検索から締め出すことになる（`/global` の事故）。
		const missing = routes
			.filter((r) => r.prerendered !== false && !r.hasSeo)
			.map((r) => r.path)
			.filter((path) => !NO_SEO_ALLOWLIST.includes(path));
		expect(missing).toEqual([]);
	});
});

describe('develop Preview host (SEO-16)', () => {
	it('marks every path on nagi-dev as noindex', () => {
		const hostRules = vercel.headers.filter((h) => h.has);
		expect(hostRules).toEqual([
			{
				source: '/(.*)',
				has: [{ type: 'host', value: 'nagi-dev.suibari.com' }],
				headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
			},
		]);
		// 同じキーが重なったときの優先はVercelの文書に無い。どれが勝っても noindex になるよう、
		// X-Robots-Tag を返す規則はすべて noindex を含める。
		const robots = vercel.headers.flatMap((h) =>
			h.headers.filter((v) => v.key.toLowerCase() === 'x-robots-tag').map((v) => v.value),
		);
		expect(robots.filter((value) => !/noindex/.test(value))).toEqual([]);
	});
});

const longLived = (value: string) => /max-age=[1-9]/.test(value) || /immutable/.test(value);
const cacheRules = vercel.headers
	.map((rule) => ({
		source: rule.source,
		value: rule.headers.find((header) => header.key.toLowerCase() === 'cache-control')?.value,
	}))
	.filter((rule): rule is { source: string; value: string } => !!rule.value);
/** そのパスに付く Cache-Control。複数の規則が当たる場合の優先は文書に無いので、重なりを許さない。 */
function cacheControlFor(path: string): string | undefined {
	const hits = cacheRules.filter((rule) => matcher(rule.source).test(path));
	expect(hits.length, `${path} must match at most one Cache-Control rule`).toBeLessThanOrEqual(1);
	return hits[0]?.value;
}

const IMAGE_CACHE = 'public, max-age=604800, stale-while-revalidate=2592000';
const BOOT_SCRIPT_CACHE = 'public, max-age=86400, stale-while-revalidate=604800';

/** 長期キャッシュの対象と期待値（#528）。 */
const LONG_CACHED: Record<string, string> = {
	'/_app/immutable/chunks/Missing.js': 'public, max-age=31536000, immutable',
	'/_app/immutable/assets/Missing.png': 'public, max-age=31536000, immutable',
	'/nagi_icon.png': IMAGE_CACHE,
	'/nagi_ogp.jpg': IMAGE_CACHE,
	'/advent/bot-santa.webp': IMAGE_CACHE,
	'/missing-image.svg': IMAGE_CACHE,
	'/favicon.ico': IMAGE_CACHE,
	'/fonts/missing.woff2': IMAGE_CACHE,
	'/sounds/missing.mp3': IMAGE_CACHE,
	'/theme-init.js': BOOT_SCRIPT_CACHE,
	'/auth-init.js': BOOT_SCRIPT_CACHE,
	'/robots.txt': 'public, max-age=86400',
	'/manifest.webmanifest': 'public, max-age=86400',
	'/manifest.en.webmanifest': 'public, max-age=86400',
	'/client-metadata.json': 'public, max-age=3600',
	'/.well-known/assetlinks.json': 'public, max-age=3600',
};

/**
 * Vercel の既定（短いキャッシュと再検証）のままにするパス。
 * Service Worker は更新の検知に、`/_app/env.js` はデプロイごとに変わる公開の環境変数に使う。
 * HTML は欠けたチャンクとの組み合わせの事故（#457）を避けるため変えない。
 */
const NOT_LONG_CACHED = [
	'/service-worker.js',
	'/_app/env.js',
	'/_app/version.json',
	'/',
	'/index.html',
	'/200.html',
	'/feed',
	'/about',
	'/news/abc',
	'/sitemap.xml',
	'/api/blob/did:plc:alice/bafkrei',
	'/api/post-card.png',
	'/.well-known/site.standard.publication/blog/did:plc:alice',
];

describe('static asset cache (#457, #528)', () => {
	it('gives each target path its intended Cache-Control', () => {
		for (const [path, value] of Object.entries(LONG_CACHED)) {
			expect(cacheControlFor(path), path).toBe(value);
		}
	});

	it('leaves the service worker, env.js, HTML and API responses on the default', () => {
		for (const path of NOT_LONG_CACHED) {
			expect(cacheControlFor(path), path).toBeUndefined();
		}
	});

	it('covers every image, font and sound shipped from static/', () => {
		const root = new URL('../../../static/', import.meta.url);
		const files = (readdirSync(root, { recursive: true }) as string[])
			.map((file) => `/${file.replaceAll('\\', '/')}`)
			.filter((file) => /\.(png|jpe?g|webp|svg|ico|gif|woff2|mp3)$/.test(file));
		expect(files.length).toBeGreaterThan(10);
		const uncovered = files.filter((file) => cacheControlFor(file) !== IMAGE_CACHE);
		expect(uncovered).toEqual([]);
	});

	it('sends every long-cached path that has no file to a no-store 404 (#457)', () => {
		// vercel.json の headers は Vercel 自身の404にも付く。長期キャッシュを付けるパスに
		// ファイルが無いと、その404を前段の CDN が長期間配り続ける。Vercel はファイルを
		// rewrites より先に返すので、最初に当たる rewrite が missing-asset なら、
		// 欠けたファイルだけがそこへ回る（api/_missing-asset.test.ts）。
		const cached = cacheRules.filter((rule) => longLived(rule.value));
		expect(cached.map((rule) => rule.source)).toContain('/_app/immutable/(.*)');
		for (const rule of cached) {
			const samples = Object.keys(LONG_CACHED).filter((path) => matcher(rule.source).test(path));
			expect(samples.length, `${rule.source} needs a sample in LONG_CACHED`).toBeGreaterThan(0);
			for (const sample of samples) {
				const first = vercel.rewrites.find((rewrite) => matcher(rewrite.source).test(sample));
				expect(first?.destination, `${sample} must fall back to a no-store 404`).toBe(
					'/api/missing-asset',
				);
			}
		}
	});
});

describe('sitemap', () => {
	it('only lists paths that are actually prerendered with seo', () => {
		const indexable = new Set(
			routes.filter((r) => r.prerendered === 'all' && r.hasSeo).map((r) => r.path),
		);
		const broken = SITEMAP_ROUTES.filter((path) => !indexable.has(path));
		expect(broken).toEqual([]);
	});

	it('is not also shipped as a static file', () => {
		// static/sitemap.xml とルートが両方あると build/sitemap.xml の取り合いになる。
		expect(existsSync(new URL('../../../static/sitemap.xml', import.meta.url))).toBe(false);
	});
});
