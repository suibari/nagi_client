import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { isCardName } from './card-names.js';
import { RenderPool, type RenderJob, type Runner, type Settled } from './pool.js';

export const KEY_HEADER = 'x-nagi-og-key';

export type ServerConfig = {
	key: string;
	concurrency: number;
	queueMax: number;
	deadlineMs: number;
};

const NO_STORE = { 'Cache-Control': 'no-store' };

function matchesKey(given: string | string[] | undefined, key: string) {
	if (typeof given !== 'string') return false;
	const a = Buffer.from(given);
	const b = Buffer.from(key);
	return a.length === b.length && timingSafeEqual(a, b);
}

function toQuery(params: URLSearchParams) {
	const query: Record<string, string | string[]> = {};
	for (const key of new Set(params.keys())) {
		const values = params.getAll(key);
		query[key] = values.length === 1 ? values[0] : values;
	}
	return query;
}

function log(entry: Record<string, unknown>) {
	// journald で1行1件として読む。DIDなどの問い合わせ内容は残さない。
	console.log(JSON.stringify({ at: new Date().toISOString(), ...entry }));
}

/**
 * OGカードの描画サービス（SEO-19）。前段（Vercelの中継関数、移行後はWorker）だけが知る鍵を
 * ヘッダーで受け取り、無い要求は描かずに返す。混んでいるときや時間切れは 503 を返し、
 * 既定の共有画像への切り替えは前段が行う。
 */
export function createOgServer(config: ServerConfig, createRunner: () => Runner) {
	const pool = new RenderPool({
		concurrency: config.concurrency,
		queueMax: config.queueMax,
		deadlineMs: config.deadlineMs,
		createRunner,
	});
	const startedAt = new Date().toISOString();

	async function handle(request: IncomingMessage, response: ServerResponse) {
		const url = new URL(request.url ?? '/', 'http://og.invalid');
		if (url.pathname === '/healthz') {
			response.writeHead(200, { ...NO_STORE, 'Content-Type': 'text/plain' }).end('ok');
			return;
		}
		if (url.pathname === '/stats') {
			if (!matchesKey(request.headers[KEY_HEADER], config.key)) {
				response.writeHead(403, NO_STORE).end();
				return;
			}
			response
				.writeHead(200, { ...NO_STORE, 'Content-Type': 'application/json' })
				.end(JSON.stringify({ startedAt, ...pool.stats() }));
			return;
		}
		const card = /^\/api\/og\/([a-z-]+)$/.exec(url.pathname)?.[1];
		if (!card || !isCardName(card)) {
			response.writeHead(404, NO_STORE).end();
			return;
		}
		if (request.method !== 'GET' && request.method !== 'HEAD') {
			response.writeHead(405, { ...NO_STORE, Allow: 'GET, HEAD' }).end();
			return;
		}
		if (!matchesKey(request.headers[KEY_HEADER], config.key)) {
			log({ card, status: 403, outcome: 'forbidden' });
			response.writeHead(403, NO_STORE).end();
			return;
		}
		const job: RenderJob = { card, method: request.method, query: toQuery(url.searchParams) };
		const settled: Settled = await pool.submit(job);
		const { outcome, result, waitMs, renderMs } = settled;
		if (outcome === 'rendered' && result) {
			response.writeHead(result.status, Object.fromEntries(result.headers));
			response.end(request.method === 'HEAD' ? undefined : result.body);
			log({ card, status: result.status, outcome, waitMs, renderMs });
			return;
		}
		response.writeHead(503, { ...NO_STORE, 'Retry-After': '5' }).end();
		log({ card, status: 503, outcome, waitMs, renderMs });
	}

	const server = createServer((request, response) => {
		handle(request, response).catch((error) => {
			console.error('og request failed', error);
			if (!response.headersSent) response.writeHead(500, NO_STORE);
			response.end();
		});
	});
	return {
		server,
		pool,
		async close() {
			await new Promise<void>((resolve) => server.close(() => resolve()));
			await pool.close();
		},
	};
}
