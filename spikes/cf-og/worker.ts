// Cloudflare Workers（static assets + Worker）への移植スパイク。本番には使わない。
import adventCard from '../../api/advent-card.js';
import missingAsset from '../../api/missing-asset.js';
import omikujiCard from '../../api/omikuji-card.js';
import postCard from '../../api/post-card.js';
import profileCard from '../../api/profile-card.js';
import spa from '../../api/spa.js';
import wrappedCard from '../../api/wrapped-card.js';
import { runVercelHandler } from './adapter.js';
import { installMemoFetch } from './memo-fetch.js';
import { applyHeaders, matchRewrite } from './vercel-routes.js';

type Env = { ASSETS: { fetch(req: Request | string): Promise<Response> } };

const handlers: Record<string, (req: any, res: any) => unknown> = {
	'advent-card': adventCard,
	'missing-asset': missingAsset,
	'omikuji-card': omikujiCard,
	'post-card': postCard,
	'profile-card': profileCard,
	spa,
	'wrapped-card': wrappedCard,
};

let installed = false;

async function route(request: Request, env: Env, url: URL): Promise<Response> {
	// 生成済みブログ記事のパスは did の `:` を含む。アセット側は `%3A` に正規化して 307 を返すため、
	// Worker で正規化済みのパスに直してから ASSETS に渡す（run_worker_first: /blog/did:*）。
	if (url.pathname.startsWith('/blog/did:')) {
		const encoded = new URL(url);
		encoded.pathname = url.pathname.replaceAll(':', '%3A');
		const asset = await env.ASSETS.fetch(new Request(encoded, request));
		if (asset.status !== 404) return asset;
	}
	const direct = /^\/api\/([a-z-]+)$/.exec(url.pathname);
	const target = direct ? url : matchRewrite(url);
	if (!target) return new Response('Not Found', { status: 404 });
	if (target.origin !== url.origin) {
		// /api/blob/* と standard.site の publication は AppView へ中継する。
		const upstream = await fetch(
			new Request(target, { method: request.method, headers: request.headers }),
		);
		return new Response(upstream.body, upstream);
	}
	if (target.pathname === '/200')
		return env.ASSETS.fetch(new Request(new URL('/200', url), request));
	const name = /^\/api\/([a-z-]+)$/.exec(target.pathname)?.[1];
	const handler = name && handlers[name];
	if (!handler) return new Response('Not Found', { status: 404 });
	return runVercelHandler(handler, new Request(target, request));
}

export default {
	async fetch(request: Request, env: Env) {
		if (!installed) {
			installed = true;
			// spa.ts は VERCEL_URL が無いと http://127.0.0.1:3000/200 を取りに行く。スパイクでは ASSETS に回す。
			installMemoFetch((u) =>
				u === 'http://127.0.0.1:3000/200' ? env.ASSETS.fetch('http://assets.local/200') : undefined,
			);
		}
		const url = new URL(request.url);
		const started = Date.now();
		const response = applyHeaders(url, await route(request, env, url));
		response.headers.set('x-spike-worker', '1');
		response.headers.set('x-spike-ms', String(Date.now() - started));
		return response;
	},
};
