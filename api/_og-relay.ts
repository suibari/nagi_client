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

function fallback(response: FunctionResponse) {
	// 前段の Cloudflare は .png の URL を既定でキャッシュする。一時的な劣化を保存させない。
	response.setHeader('Cache-Control', 'no-store');
	response.setHeader('CDN-Cache-Control', 'no-store');
	response.setHeader('Cloudflare-CDN-Cache-Control', 'no-store');
	response.setHeader('Location', '/nagi_ogp.jpg');
	response.status(307);
	return response.end();
}

/**
 * OGカードの関数を、OGサービス（og/）への中継にする（SEO-19）。
 * vercel.json の外部rewriteではリクエストヘッダー（鍵）を足せないため、関数で中継する。
 */
export function relayCard(card: string, env: () => Env = processEnv) {
	return async function handler(request: FunctionRequest, response: FunctionResponse) {
		const { NAGI_OG_ORIGIN: origin, NAGI_OG_KEY: key } = env();
		if (!origin || !key) {
			console.error('NAGI_OG_ORIGIN or NAGI_OG_KEY is not set');
			return fallback(response);
		}
		const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
		try {
			const upstream = await fetch(`${origin}/api/og/${card}${toSearch(request.query)}`, {
				method,
				headers: { [OG_KEY_HEADER]: key },
				redirect: 'manual',
				signal: AbortSignal.timeout(OG_RELAY_TIMEOUT_MS),
			});
			if (upstream.status >= 400) {
				console.warn(`og service returned ${upstream.status} for ${card}`);
				return fallback(response);
			}
			const body = method === 'HEAD' ? undefined : new Uint8Array(await upstream.arrayBuffer());
			for (const name of PASSED_HEADERS) {
				const value = upstream.headers.get(name);
				if (value !== null) response.setHeader(name, value);
			}
			response.status(upstream.status);
			return response.end(body);
		} catch (error) {
			console.warn(`og service failed for ${card}:`, error);
			return fallback(response);
		}
	};
}
