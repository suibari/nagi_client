import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from './spa.js';

const did = 'did:plc:qcwhrvzx6wmi5hz775uyi6fh';
const shell = `<html><head>
	<meta property="og:image" content="https://nagi.suibari.com/nagi_ogp.jpg" />
	<meta property="og:image:type" content="image/jpeg" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta name="twitter:image" content="https://nagi.suibari.com/nagi_ogp.jpg" />
</head></html>`;

function responseMock() {
	return {
		status: vi.fn().mockReturnThis(),
		setHeader: vi.fn(),
		send: vi.fn(),
		end: vi.fn(),
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('SPA fallback SEO', () => {
	it.each(['GET', 'HEAD'])('keeps %s fallback responses out of the index', async (method) => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html><head></head></html>')));
		const response = responseMock();

		await handler({ method, query: { did } }, response);

		expect(response.status).toHaveBeenCalledWith(200);
		expect(response.setHeader).toHaveBeenCalledWith('x-robots-tag', 'noindex, follow');
		if (method === 'GET') {
			expect(response.send).toHaveBeenCalledWith(expect.stringContaining('/api/profile-card'));
			expect(response.send).toHaveBeenCalledWith(
				expect.stringContaining('property="og:image:type" content="image/png"'),
			);
		} else {
			expect(response.send).not.toHaveBeenCalled();
			expect(response.end).toHaveBeenCalledOnce();
		}
	});

	it.each(['post', 'blog'])('uses the post card for %s pages', async (kind) => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(shell)));
		const response = responseMock();

		await handler({ method: 'GET', query: { did, rkey: '3mwz6vcf7jz2q', kind } }, response);

		const html = response.send.mock.calls[0][0] as string;
		const version = kind === 'post' ? '2' : '1';
		const image = `https://nagi.suibari.com/api/post-card?v=${version}&amp;kind=${kind}&amp;did=${encodeURIComponent(did)}&amp;rkey=3mwz6vcf7jz2q`;
		expect(html).toContain(`property="og:image" content="${image}"`);
		expect(html).toContain(`name="twitter:image" content="${image}"`);
		if (kind === 'post') {
			expect(html).not.toMatch(/og:image:(?:type|width|height)/);
		} else {
			expect(html).toContain('property="og:image:type" content="image/png"');
		}
		expect(html).not.toContain('/api/profile-card');
		expect(html.includes('rel="site.standard.document"')).toBe(kind === 'blog');
	});

	it('uses the advent card for the day in the link', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html><head></head></html>')));
		const response = responseMock();

		await handler({ method: 'GET', query: { kind: 'advent', day: '3' } }, response);

		const html = response.send.mock.calls[0][0] as string;
		expect(html).toContain('/api/advent-card?v=2&amp;year=');
		expect(html).toContain('&amp;day=3"');
		expect(html).toContain('Nagiアドベントカレンダー 12月3日のカード');
		expect(html).toContain('property="og:image:type" content="image/png"');
		expect(html).not.toContain('/api/profile-card');
	});

	it('uses the English card and title for English shares', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html><head></head></html>')));
		const response = responseMock();

		await handler({ method: 'GET', query: { kind: 'advent', day: '3', lang: 'en' } }, response);

		const html = response.send.mock.calls[0][0] as string;
		expect(html).toContain('&amp;day=3&amp;lang=en"');
		expect(html).toContain('Nagi Advent Calendar: the card for December 3');
	});

	it('keeps the site image for the advent page without a valid day', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html><head></head></html>')));
		const response = responseMock();

		await handler({ method: 'GET', query: { kind: 'advent', day: '99' } }, response);

		const html = response.send.mock.calls[0][0] as string;
		expect(html).not.toContain('/api/advent-card');
		expect(html).toContain('og:title');
	});

	describe('初凪のページ（SEO-22）', () => {
		async function render(query: Record<string, string | string[]>, method = 'GET') {
			const response = responseMock();
			await handler({ method, query }, response);
			return response;
		}

		it.each([
			['ja', {}, '初凪 2027 — Nagiに結ばれたおみくじ', 'おみくじを引いて、好きな場所に結ぼう。'],
			[
				'en',
				{ lang: 'en' },
				'Hatsunagi 2027: a fortune tied on Nagi',
				'Draw an omikuji fortune and tie it on the rope.',
			],
		])('DID なしで %s の title・説明・og:url を返す', async (_lang, query, title, description) => {
			vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-01T12:00:00+09:00'));
			vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(shell)));
			const response = await render({ kind: 'hatsunagi', ...query });

			expect(response.status).toHaveBeenCalledWith(200);
			expect(response.setHeader).toHaveBeenCalledWith('x-robots-tag', 'noindex, follow');
			expect(response.setHeader).toHaveBeenCalledWith(
				'cache-control',
				'public, max-age=0, s-maxage=300, stale-while-revalidate=86400',
			);
			const html = response.send.mock.calls[0][0] as string;
			expect(html).toContain(`<title>${title}</title>`);
			expect(html).toContain(`property="og:title" content="${title}"`);
			expect(html).toContain(`name="twitter:title" content="${title}"`);
			expect(html).toContain(`name="description" content="${description}`);
			expect(html).toContain(`property="og:description" content="${description}`);
			expect(html).toContain(`name="twitter:description" content="${description}`);
			expect(html).toContain('property="og:url" content="https://nagi.suibari.com/hatsunagi"');
			expect(html).toContain('property="og:image" content="https://nagi.suibari.com/nagi_ogp.jpg"');
			expect(html).toContain('property="og:image:type" content="image/jpeg"');
			expect(html).not.toContain('/api/');
		});

		it('UTM・preview・did が付いても同じ HTML を返す', async () => {
			vi.stubGlobal(
				'fetch',
				vi.fn(async () => new Response(shell)),
			);
			const plain = await render({ kind: 'hatsunagi' });
			const tagged = await render({ kind: 'hatsunagi', utm_source: 'x', preview: '1', did });
			expect(tagged.send.mock.calls[0][0]).toBe(plain.send.mock.calls[0][0]);
		});

		it('HEAD は本文なしの200、ほかのメソッドは405にする', async () => {
			vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(shell)));
			const head = await render({ kind: 'hatsunagi' }, 'HEAD');
			expect(head.status).toHaveBeenCalledWith(200);
			expect(head.send).not.toHaveBeenCalled();
			const post = await render({ kind: 'hatsunagi' }, 'POST');
			expect(post.status).toHaveBeenCalledWith(405);
		});

		it('shell を取れなければ /200 へ戻す', async () => {
			vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const response = await render({ kind: 'hatsunagi' });
			expect(response.status).toHaveBeenCalledWith(307);
			expect(response.setHeader).toHaveBeenCalledWith('location', '/200');
		});

		it('おみくじ1枚のリンクは、これまでどおりその人のカードにする', async () => {
			vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(shell)));
			const response = await render({ kind: 'omikuji', did });
			expect(response.send).toHaveBeenCalledWith(expect.stringContaining('/api/omikuji-card?v=1'));
		});

		it('種類の無い要求は、DID が無ければ404のままにする', async () => {
			const response = await render({});
			expect(response.status).toHaveBeenCalledWith(404);
		});
	});

	it('falls back to the profile card for an unsafe record key', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html><head></head></html>')));
		const response = responseMock();

		await handler({ method: 'GET', query: { did, rkey: '../x', kind: 'post' } }, response);

		expect(response.send).toHaveBeenCalledWith(expect.stringContaining('/api/profile-card'));
	});

	describe('ふりかえりのリンクのタイトル（SEASON-07）', () => {
		const wrapped = (body: unknown, status = 200) =>
			vi.fn(async (input: string | URL | Request) =>
				String(input).includes('/xrpc/com.suibari.nagi.getWrapped')
					? new Response(JSON.stringify(body), { status })
					: new Response(shell),
			);
		const ready = {
			status: 'ready',
			year: 2026,
			actor: { did, handle: 'alice.example', displayName: 'ありす' },
		};

		async function render(fetchMock: ReturnType<typeof vi.fn>, lang?: string) {
			vi.stubGlobal('fetch', fetchMock);
			const response = responseMock();
			await handler(
				{ method: 'GET', query: { did, kind: 'wrapped', year: '2026', ...(lang ? { lang } : {}) } },
				response,
			);
			return response.send.mock.calls[0][0] as string;
		}

		it('シェア中なら表示名を入れ、ハンドルは入れない', async () => {
			const fetchMock = wrapped(ready);
			const html = await render(fetchMock);
			expect(html).toContain('property="og:title" content="ありすの2026年のふりかえり"');
			expect(html).toContain('name="twitter:image:alt" content="ありすの2026年のふりかえり"');
			expect(html).not.toContain('alice.example');
			const appView = fetchMock.mock.calls
				.map(([url]) => String(url))
				.find((url) => url.includes('getWrapped'));
			expect(appView).toBe(
				`https://nagi-api.suibari.com/xrpc/com.suibari.nagi.getWrapped?actor=${encodeURIComponent(did)}&year=2026`,
			);
		});

		it('英語のリンクは英語の文型で表示名を入れる', async () => {
			const html = await render(wrapped(ready), 'en');
			expect(html).toContain(`property="og:title" content="ありす's 2026 on Nagi"`);
			expect(html).not.toContain('alice.example');
		});

		it.each([
			['表示名が空', { ...ready, actor: { did, handle: 'alice.example', displayName: '' } }, 200],
			[
				'表示名が空白だけ',
				{ ...ready, actor: { did, handle: 'alice.example', displayName: '  ' } },
				200,
			],
			['表示名が無い', { ...ready, actor: { did, handle: 'alice.example' } }, 200],
			['シェアしていない', { error: 'NotFound' }, 404],
			['結果ができていない', { ...ready, status: 'empty' }, 200],
		])('%s ときは名前なしのタイトルにし、ハンドルに戻さない', async (_label, body, status) => {
			const ja = await render(wrapped(body, status));
			expect(ja).toContain('property="og:title" content="Nagiの2026年のふりかえり"');
			expect(ja).not.toContain('alice.example');
			const en = await render(wrapped(body, status), 'en');
			expect(en).toContain('property="og:title" content="2026 on Nagi: a look back"');
			expect(en).not.toContain('alice.example');
		});

		it('AppView に届かなくてもページを返す', async () => {
			const html = await render(
				vi.fn(async (input: string | URL | Request) => {
					if (String(input).includes('getWrapped')) throw new TypeError('network down');
					return new Response(shell);
				}),
			);
			expect(html).toContain('property="og:title" content="Nagiの2026年のふりかえり"');
			expect(html).toContain('/api/wrapped-card?v=1');
		});

		it('HEAD では AppView を引かない', async () => {
			const fetchMock = wrapped(ready);
			vi.stubGlobal('fetch', fetchMock);
			await handler(
				{ method: 'HEAD', query: { did, kind: 'wrapped', year: '2026' } },
				responseMock(),
			);
			expect(fetchMock.mock.calls.some(([url]) => String(url).includes('getWrapped'))).toBe(false);
		});

		it('ふりかえり以外のリンクでは AppView を引かない', async () => {
			const fetchMock = wrapped(ready);
			vi.stubGlobal('fetch', fetchMock);
			await handler({ method: 'GET', query: { did } }, responseMock());
			expect(fetchMock.mock.calls.some(([url]) => String(url).includes('getWrapped'))).toBe(false);
		});
	});

	it('keeps the error fallback out of the index too', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const response = responseMock();

		await handler({ method: 'GET', query: { did } }, response);

		expect(response.setHeader).toHaveBeenCalledWith('x-robots-tag', 'noindex, follow');
		expect(response.status).toHaveBeenCalledWith(307);
		expect(response.setHeader).toHaveBeenCalledWith('location', '/200');
	});
});
