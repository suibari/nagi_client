import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import adventCard from './advent-card.js';
import omikujiCard from './omikuji-card.js';
import type { FunctionRequest, ImageFunctionResponse } from './ogp.js';
import postCard from './post-card.js';
import profileCard from './profile-card.js';
import wrappedCard from './wrapped-card.js';

// 他のテストは @vercel/og をモックするため、ライブラリの更新で関数が読み込み時に落ちても気づけない（#445）。
// ここでは本物の ImageResponse で描き、PNG が返ることを確かめる。AppView とフォントの取得だけ差し替える。

const did = 'did:plc:alice';
const actor = { did, handle: 'alice.example', displayName: 'Alice' };

const APPVIEW: Record<string, unknown> = {
	'com.suibari.nagi.getProfile': {
		profile: { ...actor, comment: 'hello', tags: ['nagi'], joinedAt: '2026-01-01T00:00:00Z' },
	},
	'com.suibari.nagi.getThread': {
		thread: {
			post: { uri: `at://${did}/com.suibari.nagi.post/abc`, author: actor, text: 'Hello Nagi' },
		},
	},
	'com.suibari.nagi.getAdventCalendar': {
		cards: [
			{
				day: 1,
				actor,
				titleJa: 'Title',
				titleEn: 'Title',
				commentJa: 'Comment',
				commentEn: 'Comment',
			},
		],
	},
	'com.suibari.nagi.getWrapped': {
		year: 2026,
		status: 'ready',
		actor,
		buzzwords: [{ term: 'calm', comment: 'A calm year' }],
		emojis: [{ emoji: '🌊', weight: 3 }],
	},
	'com.suibari.nagi.getOmikuji': {
		year: 2027,
		title: 'Daikichi',
		items: [
			{ key: 'luck', labelJa: 'Luck', labelEn: 'Luck', commentJa: 'Good', commentEn: 'Good' },
		],
		actor,
	},
};

// カードのコードは @types/node を前提にしないため、node:fs は型の付かない動的 import で読む。
const { readFile } = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as {
	readFile(path: URL): Promise<Uint8Array<ArrayBuffer>>;
};

const FONT_URL = 'https://fonts.gstatic.test/font.ttf';
const FONT_FILE = new URL('../../node_modules/@vercel/og/dist/Geist-Regular.ttf', import.meta.url);

async function stubFetch(input: string | URL | Request) {
	const url = new URL(input instanceof Request ? input.url : input);
	if (url.origin === 'https://nagi-api.suibari.com' && url.pathname.startsWith('/xrpc/')) {
		const body = APPVIEW[url.pathname.slice('/xrpc/'.length)];
		if (body) return Response.json(body);
	}
	// カードが読む自サイトの画像は static/ の実物を返す。
	if (url.origin === 'https://nagi.suibari.com' && url.pathname.endsWith('.png')) {
		const file = await readFile(new URL(`../../static${url.pathname}`, import.meta.url));
		return new Response(file, { headers: { 'content-type': 'image/png' } });
	}
	// Google Fonts の代わりに、@vercel/og 同梱の TTF を返す（ネットワークに出ない）。
	if (url.hostname === 'fonts.googleapis.com') {
		return new Response(`src: url(${FONT_URL}) format('truetype');`, {
			headers: { 'content-type': 'text/css' },
		});
	}
	if (url.href === FONT_URL) return new Response(await readFile(FONT_FILE));
	return new Response(null, { status: 503 });
}

type Captured = { status?: number; headers: Record<string, string>; body?: Uint8Array };

type Handler = (request: FunctionRequest, response: ImageFunctionResponse) => Promise<unknown>;

async function render(handler: Handler, query: FunctionRequest['query']) {
	const captured: Captured = { headers: {} };
	const response: ImageFunctionResponse = {
		status(code: number) {
			captured.status = code;
			return response;
		},
		setHeader(key: string, value: string) {
			captured.headers[key.toLowerCase()] = value;
		},
		end(body?: Uint8Array) {
			captured.body = body;
		},
	};
	await handler({ method: 'GET', query }, response);
	return captured;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function expectCardPng(captured: Captured) {
	expect(captured.status).toBe(200);
	expect(captured.headers.location).toBeUndefined();
	expect(captured.headers['content-type']).toMatch(/^image\/png/);
	const png = captured.body!;
	expect([...png.subarray(0, 8)]).toEqual(PNG_SIGNATURE);
	const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
	expect([view.getUint32(16), view.getUint32(20)]).toEqual([1200, 630]);
}

describe('share image functions render with the real @vercel/og', () => {
	beforeEach(() => {
		vi.stubGlobal('fetch', vi.fn(stubFetch));
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		vi.spyOn(console, 'error');
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	const cases: Array<[string, Handler, FunctionRequest['query']]> = [
		['profile-card', profileCard, { did }],
		['post-card', postCard, { did, rkey: 'abc', kind: 'post' }],
		['advent-card', adventCard, { day: '1', year: '2026' }],
		['wrapped-card', wrappedCard, { did, year: '2026' }],
		['omikuji-card', omikujiCard, { did, year: '2027' }],
	];

	for (const [name, handler, query] of cases) {
		for (const lang of ['ja', 'en']) {
			it(`${name} (${lang}) returns a 1200x630 PNG instead of the default image`, async () => {
				const captured = await render(handler, lang === 'en' ? { ...query, lang } : query);
				expect(console.error).not.toHaveBeenCalled();
				expectCardPng(captured);
			}, 30_000);
		}
	}
});
