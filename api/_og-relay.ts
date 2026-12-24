type FunctionRequest = {
	method?: string;
	query: Record<string, string | string[] | undefined>;
};

type FunctionResponse = {
	status(code: number): FunctionResponse;
	setHeader(name: string, value: string): void;
	end(body?: Uint8Array): void;
};

type Env = Record<string, string | undefined>;

/** OGサービスに描かせてから既定画像へ逃がすまでの上限（SEO-19）。サービス側の締め切りより少し長い。 */
export const OG_RELAY_TIMEOUT_MS = 5_000;
export const OG_KEY_HEADER = 'X-Nagi-OG-Key';
const PASSED_HEADERS = ['content-type', 'cache-control', 'content-disposition', 'location'];

const processEnv = (): Env => (globalThis as { process?: { env?: Env } }).process?.env ?? {};

function toSearch(query: FunctionRequest['query']) {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(query)) {
		for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
			params.append(key, item);
		}
	}
	const search = params.toString();
	return search ? `?${search}` : '';
}

const FALLBACK_HEADERS = {
	// 前段の Cloudflare は .png の URL を既定でキャッシュする。一時的な劣化を保存させない。
	'Cache-Control': 'no-store',
	'CDN-Cache-Control': 'no-store',
	'Cloudflare-CDN-Cache-Control': 'no-store',
	Location: '/nagi_ogp.jpg',
};

export const cardFallback = () => new Response(null, { status: 307, headers: FALLBACK_HEADERS });

export type CardRelayEnv = { NAGI_OG_ORIGIN?: string; NAGI_OG_KEY?: string };

/**
 * OGサービス（og/）にカードを描かせる（SEO-19）。Vercelの関数とWorkerの両方から使う。
 * 画像か、カードの処理が返した307ならそのまま返し、それ以外は保存させない既定画像への307にする。
 */
export async function fetchCard(
	card: string,
	method: string | undefined,
	search: string,
	env: CardRelayEnv,
	init: RequestInit = {},
): Promise<Response> {
	const { NAGI_OG_ORIGIN: origin, NAGI_OG_KEY: key } = env;
	if (!origin || !key) {
		console.error('NAGI_OG_ORIGIN or NAGI_OG_KEY is not set');
		return cardFallback();
	}
	const head = method === 'HEAD';
	try {
		const upstream = await fetch(`${origin}/api/og/${card}${search}`, {
			...init,
			method: head ? 'HEAD' : 'GET',
			headers: { [OG_KEY_HEADER]: key },
			redirect: 'manual',
			signal: AbortSignal.timeout(OG_RELAY_TIMEOUT_MS),
		});
		if (upstream.status >= 400) {
			console.warn(`og service returned ${upstream.status} for ${card}`);
			return cardFallback();
		}
		// 時間切れの中で本文まで読み切る。途中で切れたら既定画像へ逃がす。
		const body = head ? null : await upstream.arrayBuffer();
		const headers = new Headers();
		for (const name of PASSED_HEADERS) {
			const value = upstream.headers.get(name);
			if (value !== null) headers.set(name, value);
		}
		return new Response(body, { status: upstream.status, headers });
	} catch (error) {
		console.warn(`og service failed for ${card}:`, error);
		return cardFallback();
	}
}

/**
 * Vercelの関数として、カードをOGサービスへ中継する。
 * vercel.json の外部rewriteではリクエストヘッダー（鍵）を足せないため、関数で中継する。
 */
export function relayCard(card: string, env: () => Env = processEnv) {
	return async function handler(request: FunctionRequest, response: FunctionResponse) {
		const relayed = await fetchCard(card, request.method, toSearch(request.query), env());
		relayed.headers.forEach((value, name) => response.setHeader(name, value));
		response.status(relayed.status);
		if (request.method === 'HEAD' || relayed.body === null) return response.end();
		return response.end(new Uint8Array(await relayed.arrayBuffer()));
	};
}
