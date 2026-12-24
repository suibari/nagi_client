// Workers Free 構成のスパイク：OG カードは AppView へ中継し、Worker では描画しない。本番には使わない。
import missingAsset from '../../api/missing-asset.js';
import spa from '../../api/spa.js';
import { runVercelHandler } from './adapter.js';
import { applyHeaders, matchRewrite } from './vercel-routes.js';

type Env = { ASSETS: { fetch(req: Request | string): Promise<Response> }; OG_ORIGIN: string };

const CARDS = new Set(['profile-card', 'post-card', 'advent-card', 'wrapped-card', 'omikuji-card']);
const handlers: Record<string, (req: any, res: any) => unknown> = {
	'missing-asset': missingAsset,
	spa,
};
let shellFetch: ((u: string) => Promise<Response>) | undefined;
const realFetch = globalThis.fetch.bind(globalThis);
// spa.ts は VERCEL_URL が無いと http://127.0.0.1:3000/200 を取りに行く。本実装では ASSETS を直接使う。
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
	const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	if (u === 'http://127.0.0.1:3000/200' && shellFetch) return shellFetch(u);
	return realFetch(input as RequestInfo, init);
}) as typeof fetch;

const fallbackImage = () =>
	new Response(null, {
		status: 307,
		headers: { Location: '/nagi_ogp.jpg', 'Cache-Control': 'no-store' },
	});

async function card(name: string, url: URL, env: Env, request: Request) {
	// AppView が落ちている・遅いときは既定の共有画像へ逃がす（現行の fallback() と同じ形）。
	try {
		const upstream = await fetch(`${env.OG_ORIGIN}/api/og/${name}${url.search}`, {
			method: request.method === 'HEAD' ? 'HEAD' : 'GET',
			signal: AbortSignal.timeout(8_000),
			// AppView が返す既定画像への 307 はたどらず、そのまま共有先へ返す。
			redirect: 'manual',
			cf: { cacheEverything: true },
		} as RequestInit);
		if (upstream.status >= 500) return fallbackImage();
		return new Response(upstream.body, upstream);
	} catch {
		return fallbackImage();
	}
}

async function route(request: Request, env: Env, url: URL): Promise<Response> {
	if (url.pathname.startsWith('/blog/did:')) {
		const encoded = new URL(url);
		encoded.pathname = url.pathname.replaceAll(':', '%3A');
		const asset = await env.ASSETS.fetch(new Request(encoded, request));
		if (asset.status !== 404) return asset;
	}
	const direct = /^\/api\/([a-z-]+)$/.exec(url.pathname);
	if (direct && CARDS.has(direct[1])) return card(direct[1], url, env, request);
	const target = direct ? url : matchRewrite(url);
	if (!target) return new Response('Not Found', { status: 404 });
	if (target.origin !== url.origin) {
		const upstream = await fetch(target, {
			method: request.method,
			headers: { Accept: request.headers.get('Accept') ?? '*/*' },
			// /api/blob は CID で不変。Worker は前段キャッシュより先に動くので、中継の fetch 側でエッジに載せる。
			cf: {
				cacheEverything: true,
				cacheTtlByStatus: { '200-299': 86400, '404': 60, '500-599': 0 },
			},
		} as RequestInit);
		return new Response(upstream.body, upstream);
	}
	if (target.pathname === '/200')
		return env.ASSETS.fetch(new Request(new URL('/200', url), request));
	const name = /^\/api\/([a-z-]+)$/.exec(target.pathname)?.[1];
	const handler = name && handlers[name];
	if (!handler) return new Response('Not Found', { status: 404 });
	return runVercelHandler(handler, new Request(target, request));
}

// --- 計測専用：I/O をすべてメモリ上の偽物にして、同じ処理を n 回まわす -------------------
const SHELL = new TextEncoder().encode(
	'<!doctype html><html><head><title>Nagi</title>' +
		'<meta name="x" content="y">'.repeat(400) +
		'</head><body></body></html>',
);
const BLOB = new Uint8Array(60_000);
async function bench(url: URL, env: Env) {
	const n = Number(url.searchParams.get('n') ?? 1000);
	const path = url.searchParams.get('path') ?? '/';
	const fakeEnv: Env = {
		OG_ORIGIN: 'http://og.invalid',
		ASSETS: {
			fetch: async () => new Response(SHELL, { headers: { 'content-type': 'text/html' } }),
		},
	};
	shellFetch = async () => new Response(SHELL, { headers: { 'content-type': 'text/html' } });
	const saved = globalThis.fetch;
	globalThis.fetch = (async (input: any) => {
		const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
		if (u === 'http://127.0.0.1:3000/200') return shellFetch!(u);
		return new Response(BLOB, {
			headers: {
				'content-type': 'image/jpeg',
				'cache-control': 'public, max-age=86400, immutable',
			},
		});
	}) as typeof fetch;
	const spin = Date.now();
	let x = 0;
	for (let i = 0; i < 2e7; i++) x += i % 7;
	const spinMs = Date.now() - spin;
	const t0 = Date.now();
	for (let i = 0; i < n; i++) {
		const u = new URL(path, 'https://nagi.suibari.com');
		const res = applyHeaders(u, await route(new Request(u), fakeEnv, u));
		await res.arrayBuffer();
	}
	const ms = Date.now() - t0;
	globalThis.fetch = saved;
	shellFetch = () => env.ASSETS.fetch('http://assets.local/200');
	return Response.json({ path, n, totalMs: ms, perReqMs: ms / n, clockCheckSpinMs: spinMs, x });
}

export default {
	async fetch(request: Request, env: Env) {
		if (new URL(request.url).pathname === '/__spike/bench') return bench(new URL(request.url), env);
		shellFetch ??= () => env.ASSETS.fetch('http://assets.local/200');
		const url = new URL(request.url);
		return applyHeaders(url, await route(request, env, url));
	},
};
