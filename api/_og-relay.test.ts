import { afterEach, describe, expect, it, vi } from 'vitest';
import { OG_KEY_HEADER, relayCard } from './_og-relay.js';

const env = { NAGI_OG_ORIGIN: 'https://og.example', NAGI_OG_KEY: 'secret' };

function createResponse() {
	const response = {
		statusCode: 200,
		headers: new Map<string, string>(),
		body: undefined as Uint8Array | undefined,
		status(code: number) {
			response.statusCode = code;
			return response;
		},
		setHeader(name: string, value: string) {
			response.headers.set(name.toLowerCase(), value);
		},
		end(body?: Uint8Array) {
			response.body = body;
		},
	};
	return response;
}

function expectFallback(response: ReturnType<typeof createResponse>) {
	expect(response.statusCode).toBe(307);
	expect(response.headers.get('location')).toBe('/nagi_ogp.jpg');
	expect(response.headers.get('cache-control')).toBe('no-store');
	expect(response.headers.get('cloudflare-cdn-cache-control')).toBe('no-store');
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('OGカードの中継（SEO-19）', () => {
	it('鍵を付けてOGサービスへ問い合わせ、画像とキャッシュのヘッダーを返す', async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(new Uint8Array([1, 2, 3]), {
					status: 200,
					headers: {
						'content-type': 'image/png',
						'cache-control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
						'x-internal': 'drop',
					},
				}),
		);
		vi.stubGlobal('fetch', fetchMock);
		const response = createResponse();
		await relayCard('post-card', () => env)(
			{ method: 'GET', query: { did: 'did:plc:a', rkey: 'abc', tag: ['x', 'y'] } },
			response,
		);
		const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('https://og.example/api/og/post-card?did=did%3Aplc%3Aa&rkey=abc&tag=x&tag=y');
		expect(init.headers).toEqual({ [OG_KEY_HEADER]: 'secret' });
		expect(init.redirect).toBe('manual');
		expect(response.statusCode).toBe(200);
		expect(response.headers.get('cache-control')).toContain('s-maxage=3600');
		expect(response.headers.has('x-internal')).toBe(false);
		expect(response.body).toEqual(new Uint8Array([1, 2, 3]));
	});

	it('カード関数の既定画像への転送はそのまま返す', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(
				async () => new Response(null, { status: 307, headers: { location: '/nagi_ogp.jpg' } }),
			),
		);
		const response = createResponse();
		await relayCard('profile-card', () => env)({ method: 'GET', query: { did: 'x' } }, response);
		expect(response.statusCode).toBe(307);
		expect(response.headers.get('location')).toBe('/nagi_ogp.jpg');
		expect(response.headers.has('cache-control')).toBe(false);
	});

	it.each([403, 500, 503])(
		'OGサービスが %i を返したら保存させずに既定画像へ逃がす',
		async (status) => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			vi.stubGlobal(
				'fetch',
				vi.fn(async () => new Response(null, { status })),
			);
			const response = createResponse();
			await relayCard('profile-card', () => env)({ method: 'GET', query: {} }, response);
			expectFallback(response);
		},
	);

	it('OGサービスに届かない・時間切れなら既定画像へ逃がす', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new DOMException('timed out', 'TimeoutError');
			}),
		);
		const response = createResponse();
		await relayCard('advent-card', () => env)({ method: 'GET', query: {} }, response);
		expectFallback(response);
	});

	it('環境変数が無ければ問い合わせずに既定画像へ逃がす', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const response = createResponse();
		await relayCard('omikuji-card', () => ({}))({ method: 'GET', query: {} }, response);
		expect(fetchMock).not.toHaveBeenCalled();
		expectFallback(response);
	});

	it('HEADは本文を読まずに返す', async () => {
		const fetchMock = vi.fn(
			async () => new Response(null, { status: 200, headers: { 'content-type': 'image/png' } }),
		);
		vi.stubGlobal('fetch', fetchMock);
		const response = createResponse();
		await relayCard('wrapped-card', () => env)({ method: 'HEAD', query: {} }, response);
		expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].method).toBe('HEAD');
		expect(response.statusCode).toBe(200);
		expect(response.body).toBeUndefined();
	});
});
