import { fetchCard, type CardRelayEnv } from '../api/_og-relay.js';
import { renderSpa, type SpaQuery } from '../api/_spa-shell.js';
import { isCardName } from '../og/card-names.js';
import vercel from '../vercel.json';
import { createRoutes, type VercelConfig } from './routes.js';

export type Env = CardRelayEnv & {
	ASSETS: { fetch(request: Request): Promise<Response> };
};

const routes = createRoutes(vercel as VercelConfig);
const APPVIEW_ORIGIN = 'https://nagi-api.suibari.com';

const notFound = () =>
	new Response('Not Found', {
		status: 404,
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			'Cache-Control': 'public, max-age=0, must-revalidate',
		},
	});

/** `/_app/immutable/` に無いファイル。デプロイの切り替わりの一瞬だけ起きるので、どこにも保存させない（D8）。 */
const missingAsset = (method: string) =>
	new Response(null, {
		status: method === 'GET' || method === 'HEAD' ? 404 : 405,
		headers: {
			'Cache-Control': 'no-store',
			'CDN-Cache-Control': 'no-store',
			'Cloudflare-CDN-Cache-Control': 'no-store',
			'Content-Type': 'text/plain; charset=utf-8',
		},
	});

function toQuery(params: URLSearchParams): SpaQuery {
	const query: SpaQuery = {};
	for (const key of new Set(params.keys())) {
		const values = params.getAll(key);
		query[key] = values.length === 1 ? values[0] : values;
	}
	return query;
}

const asset = (env: Env, request: Request, path: string) =>
	env.ASSETS.fetch(new Request(new URL(path, request.url), request));

/** AppView への外部 rewrite。Worker は前段のキャッシュより先に動くので、取得側でエッジに載せる。 */
function proxyAppView(target: URL, request: Request) {
	const blob = target.pathname.startsWith('/api/blob/');
	return fetch(target, {
		method: request.method === 'HEAD' ? 'HEAD' : 'GET',
		headers: { Accept: request.headers.get('Accept') ?? '*/*' },
		// blob は CID で中身が決まる。一時的な失敗だけは保存しない。
		cf: blob
			? { cacheEverything: true, cacheTtlByStatus: { '200-299': 86_400, '404': 60, '500-599': -1 } }
			: undefined,
	} as RequestInit).then((upstream) => new Response(upstream.body, upstream));
}

async function api(name: string, target: URL, request: Request, env: Env) {
	if (isCardName(name)) {
		// Worker の応答はエッジに載らないので、OGサービスからの取得をカードの s-maxage でエッジに載せる。
		// 既定画像への307やエラーは保存しない（負のTTLは保存しない指定）。
		return fetchCard(name, request.method, target.search, env, {
			cf: { cacheEverything: true, cacheTtlByStatus: { '300-599': -1 } },
		} as RequestInit);
	}
	if (name === 'spa') {
		return renderSpa(request.method, toQuery(target.searchParams), () =>
			asset(env, new Request(target, { headers: { Accept: 'text/html' } }), '/200'),
		);
	}
	if (name === 'missing-asset') return missingAsset(request.method);
	return notFound();
}

/** 静的アセットに無かった要求（と run_worker_first の /blog/did:*）だけがここへ来る。 */
export async function route(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url);
	if (url.pathname.startsWith('/blog/did:')) {
		// アセットの配信はパスの `:` を `%3A` に直して307を返すので、直したパスで生成済みの記事を引く。
		const encoded = new URL(url);
		encoded.pathname = url.pathname.replaceAll(':', '%3A');
		// 記事が無いときの /blog/:did への転送などは、直す前のパスで下の規則に任せる。
		const article = await env.ASSETS.fetch(new Request(encoded, request));
		if (article.ok || article.status === 304) return article;
	}
	const redirected = routes.redirect(url);
	if (redirected) return redirected;
	const direct = /^\/api\/([a-z-]+)$/.exec(url.pathname)?.[1];
	if (direct) return api(direct, url, request, env);
	const target = routes.rewrite(url);
	if (!target) return notFound();
	if (target.origin === APPVIEW_ORIGIN) return proxyAppView(target, request);
	if (target.origin !== url.origin) return notFound();
	if (target.pathname === '/200') return asset(env, request, '/200');
	const name = /^\/api\/([a-z-]+)$/.exec(target.pathname)?.[1];
	return name ? api(name, target, request, env) : notFound();
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		return routes.applyHeaders(url, await route(request, env));
	},
};
