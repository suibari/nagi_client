import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from './index.js';
import vercel from '../vercel.json';
import { compileSource, createRoutes, type VercelConfig } from './routes.js';

const did = 'did:plc:alice';
const SHELL = '<html><head><title>Nagi</title></head><body></body></html>';

function createEnv(files: Record<string, string> = {}) {
	const requests: Request[] = [];
	const env: Env = {
		NAGI_OG_ORIGIN: 'https://og.example',
		NAGI_OG_KEY: 'secret',
		ASSETS: {
			async fetch(request: Request) {
				requests.push(request);
				const path = new URL(request.url).pathname;
				if (path === '/200')
					return new Response(SHELL, { headers: { 'content-type': 'text/html' } });
				if (path in files) return new Response(files[path]);
				return new Response('not found', { status: 404 });
			},
		},
	};
	return { env, requests };
}

const get = (env: Env, path: string, init?: RequestInit) =>
	worker.fetch(new Request(`https://nagi.suibari.com${path}`, init), env);

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('vercel.json の規則の解釈', () => {
	it('名前付きの部分・空も含む :path*・(.*) を Vercel と同じに読む', () => {
		expect(compileSource('/thread/:did/:rkey').exec('/thread/did:plc:a/abc')?.groups).toEqual({
			did: 'did:plc:a',
			rkey: 'abc',
		});
		const splat = compileSource('/settings/:path*');
		expect(splat.test('/settings')).toBe(true);
		expect(splat.test('/settings/profile/x')).toBe(true);
		expect(splat.test('/settingsx')).toBe(false);
		expect(compileSource('/_app/immutable/(.*)').test('/_app/immutable/a.js')).toBe(true);
		expect(compileSource('/client-metadata.json').test('/client-metadataxjson')).toBe(false);
	});

	it('rewrite は元の問い合わせのうち行き先に無い名前だけを引き継ぐ', () => {
		const routes = createRoutes({
			headers: [],
			redirects: [],
			rewrites: [{ source: '/profile/:did', destination: '/api/spa?did=:did' }],
		});
		const target = routes.rewrite(new URL(`https://nagi.suibari.com/profile/${did}?lang=en&did=x`));
		expect(target?.pathname).toBe('/api/spa');
		expect(target?.searchParams.get('did')).toBe(did);
		expect(target?.searchParams.get('lang')).toBe('en');
	});

	it('nagi-dev のホスト条件の noindex は nagi-dev にだけ付く（SEO-16）', () => {
		const routes = createRoutes({
			headers: [
				{
					source: '/(.*)',
					has: [{ type: 'host', value: 'nagi-dev.suibari.com' }],
					headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
				},
			],
			redirects: [],
			rewrites: [],
		});
		const dev = routes.applyHeaders(new URL('https://nagi-dev.suibari.com/blog/a'), new Response());
		const prod = routes.applyHeaders(new URL('https://nagi.suibari.com/blog/a'), new Response());
		expect(dev.headers.get('x-robots-tag')).toBe('noindex, nofollow');
		expect(prod.headers.has('x-robots-tag')).toBe(false);
	});
});

describe('Worker の振り分け（静的アセットに無かった要求）', () => {
	it('アプリ専用ルートは 200.html を返し、規則のヘッダーを付ける', async () => {
		const { env, requests } = createEnv();
		const response = await get(env, '/feed');
		expect(response.status).toBe(200);
		expect(await response.text()).toBe(SHELL);
		expect(new URL(requests[0].url).pathname).toBe('/200');
		expect(response.headers.get('x-robots-tag')).toBe('noindex, follow');
		expect(response.headers.get('x-frame-options')).toBe('DENY');
	});

	it('プロフィールのURLは shell に OGP を差し込み、索引させない', async () => {
		const { env } = createEnv();
		const response = await get(env, `/profile/${did}`);
		const html = await response.text();
		expect(response.status).toBe(200);
		expect(html).toContain('/api/profile-card');
		expect(response.headers.get('x-robots-tag')).toBe('noindex, follow');
	});

	it('初凪のページは問い合わせが付いても OGP を差し込み、kind を上書きさせない（SEO-22）', async () => {
		const { env, requests } = createEnv();
		const plain = await (await get(env, '/hatsunagi')).text();
		expect(plain).toContain('property="og:url" content="https://nagi.suibari.com/hatsunagi"');
		expect(plain).toMatch(/<title>初凪 \d{4} — /);
		expect(new URL(requests[0].url).pathname).toBe('/200');

		for (const query of ['preview=1', 'utm_source=x&utm_medium=social', 'kind=omikuji']) {
			const response = await get(env, `/hatsunagi?${query}`);
			expect(response.status, query).toBe(200);
			expect(await response.text(), query).toBe(plain);
			expect(response.headers.get('x-robots-tag')).toBe('noindex, follow');
		}
		const en = await (await get(env, '/hatsunagi?utm_source=x&lang=en')).text();
		expect(en).toMatch(/<title>Hatsunagi \d{4}: /);

		const one = await (await get(env, `/hatsunagi/${did}?kind=hatsunagi`)).text();
		expect(one).toContain('/api/omikuji-card');
	});

	it('/hatsunagi の rewrite は問い合わせを行き先へ引き継ぐ（SEO-22）', () => {
		const target = createRoutes(vercel as VercelConfig).rewrite(
			new URL(
				'https://nagi.suibari.com/hatsunagi?utm_source=x&utm_campaign=ny&lang=en&preview=1&kind=blog',
			),
		);
		expect(target?.pathname).toBe('/api/spa');
		expect(Object.fromEntries(target!.searchParams)).toEqual({
			kind: 'hatsunagi',
			utm_source: 'x',
			utm_campaign: 'ny',
			lang: 'en',
			preview: '1',
		});
		expect(target?.searchParams.getAll('kind')).toEqual(['hatsunagi']);
	});

	it('カードは鍵を付けて OG サービスへ中継し、画像だけをエッジに載せる指定にする', async () => {
		const fetchMock = vi.fn(
			async () => new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/png' } }),
		);
		vi.stubGlobal('fetch', fetchMock);
		const { env } = createEnv();
		const response = await get(env, `/api/post-card?did=${did}&rkey=abc`);
		expect(response.status).toBe(200);
		const [url, init] = fetchMock.mock.calls[0] as unknown as [
			string,
			RequestInit & { cf: unknown },
		];
		expect(url).toBe(`https://og.example/api/og/post-card?did=${did}&rkey=abc`);
		expect(init.headers).toEqual({ 'X-Nagi-OG-Key': 'secret' });
		expect(init.cf).toEqual({ cacheEverything: true, cacheTtlByStatus: { '300-599': -1 } });
	});

	it('OG サービスが落ちていれば保存させない既定画像への307にする（SEO-19）', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new TypeError('fetch failed');
			}),
		);
		const { env } = createEnv();
		const response = await get(env, `/api/profile-card?did=${did}`);
		expect(response.status).toBe(307);
		expect(response.headers.get('location')).toBe('/nagi_ogp.jpg');
		expect(response.headers.get('cache-control')).toBe('no-store');
	});

	it('ビルドに無いチャンクは保存させない404にする（D8）', async () => {
		const { env } = createEnv();
		const response = await get(env, '/_app/immutable/chunks/missing.js');
		expect(response.status).toBe(404);
		expect(response.headers.get('cache-control')).toBe('no-store');
		expect(response.headers.get('cloudflare-cdn-cache-control')).toBe('no-store');
	});

	it('blob は AppView へ中継し、CID で決まる中身をエッジに載せる', async () => {
		const fetchMock = vi.fn(
			async () => new Response('img', { headers: { 'content-type': 'image/jpeg' } }),
		);
		vi.stubGlobal('fetch', fetchMock);
		const { env } = createEnv();
		const response = await get(env, `/api/blob/${encodeURIComponent(did)}/bafkrei`);
		expect(await response.text()).toBe('img');
		const [target, init] = fetchMock.mock.calls[0] as unknown as [
			URL,
			RequestInit & { cf: unknown },
		];
		expect(String(target)).toBe(
			`https://nagi-api.suibari.com/api/blob/${encodeURIComponent(did)}/bafkrei`,
		);
		expect(init.cf).toMatchObject({ cacheEverything: true });
	});

	it('生成済みの記事は `:` を直したパスで引き、無い記事は /api/spa へ回す', async () => {
		const path = `/blog/${did.replaceAll(':', '%3A')}/abc`;
		const { env, requests } = createEnv({ [path]: '<html>article</html>' });
		const article = await get(env, `/blog/${did}/abc`);
		expect(await article.text()).toBe('<html>article</html>');
		expect(new URL(requests[0].url).pathname).toBe(path);

		const missing = await get(env, `/blog/${did}/zzz`);
		expect(await missing.text()).toContain('/api/post-card');
	});

	it('記事の一覧の古いURLは、`:` のままのプロフィールへ転送する', async () => {
		const { env } = createEnv();
		const response = await get(env, `/blog/${did}`);
		expect(response.status).toBe(307);
		expect(response.headers.get('location')).toBe(`/profile/${did}`);
	});

	it('知らないURLは404にする（SEO-05）', async () => {
		const { env } = createEnv();
		expect((await get(env, '/no-such-page')).status).toBe(404);
		expect((await get(env, '/api/no-such-function')).status).toBe(404);
	});
});
