import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	blueskyShareUrl,
	nagiPageUrl,
	shareBody,
	trackShareClick,
	withShareLang,
	xShareUrl,
} from './share';
import { omikujiShareUrl } from '$lib/seasonal/omikuji';
import { wrappedShareUrl } from '$lib/seasonal/wrapped';
import { en } from '$lib/i18n/en';
import { ja } from '$lib/i18n/ja';

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('share intent URLs', () => {
	const text = '初凪のおみくじは「大吉 & 晴れ」でした';
	const url = 'https://nagi.suibari.com/hatsunagi/did:plc:abc?year=2027';

	it('BlueskyとNagiには文とリンクを1つの本文で渡す', () => {
		expect(shareBody(text, url)).toBe(`${text}\n${url}`);
		const intent = new URL(blueskyShareUrl(text, url));
		expect(intent.origin + intent.pathname).toBe('https://bsky.app/intent/compose');
		expect(intent.searchParams.get('text')).toBe(`${text}\n${url}`);
	});

	it('Xには文とリンクを分けて渡す', () => {
		const intent = new URL(xShareUrl(text, url));
		expect(intent.origin + intent.pathname).toBe('https://x.com/intent/post');
		expect(intent.searchParams.get('text')).toBe(text);
		expect(intent.searchParams.get('url')).toBe(url);
	});
});

describe('nagiPageUrl', () => {
	it('表示中のオリジンにパスを付ける', () => {
		expect(nagiPageUrl('/news/abc', 'http://localhost:5173')).toBe(
			'http://localhost:5173/news/abc',
		);
		expect(nagiPageUrl('/thread/did:plc:a/r?diary', 'https://nagi.suibari.com')).toBe(
			'https://nagi.suibari.com/thread/did:plc:a/r?diary',
		);
	});

	it('location が無ければ正規のオリジンを使う', () => {
		vi.stubGlobal('location', undefined);
		expect(nagiPageUrl('/blog/did:plc:a/r')).toBe('https://nagi.suibari.com/blog/did:plc:a/r');
	});
});

describe('trackShareClick', () => {
	function mockTracker({
		doNotTrack = '0',
		websiteId = 'site-id',
		origin = 'https://nagi.suibari.com',
	} = {}) {
		const send = vi.fn();
		vi.stubGlobal('location', new URL(origin));
		vi.stubGlobal('document', {
			referrer: '',
			querySelector: () => (websiteId ? { dataset: { websiteId } } : null),
		});
		vi.stubGlobal('window', {
			navigator: { doNotTrack },
			umami: {
				track: (payload: (defaults: object) => object) =>
					send(
						payload({
							website: websiteId,
							hostname: 'nagi.suibari.com',
							screen: '1x1',
							language: 'ja',
						}),
					),
			},
		});
		return send;
	}

	it('宛先とシェアの種類を固定のルートIDで送る', () => {
		const send = mockTracker();
		trackShareClick('x', 'omikuji', '/hatsunagi/[did]');
		expect(send).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				name: 'share_click',
				url: '/hatsunagi/[did]',
				data: { destination: 'x', share_kind: 'omikuji' },
			}),
		);
	});

	it.each(['blog', 'news'] as const)('読み物のページのシェア %s を送る', (kind) => {
		const send = mockTracker();
		trackShareClick('copy_link', kind, '/news/[rkey]');
		expect(send).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ data: { destination: 'copy_link', share_kind: kind } }),
		);
	});

	it('いまのbotたんの画像のNagiへの投稿と保存を送る（UI-18）', () => {
		const send = mockTracker();
		trackShareClick('nagi', 'bot_now', '/feed');
		trackShareClick('save_image', 'bot_now', '/feed');
		expect(send.mock.calls.map(([payload]) => payload.data)).toEqual([
			{ destination: 'nagi', share_kind: 'bot_now' },
			{ destination: 'save_image', share_kind: 'bot_now' },
		]);
	});

	it('許可値でない値は送らない', () => {
		const send = mockTracker();
		trackShareClick('line' as never, 'advent', '/advent');
		trackShareClick('nagi', 'radio' as never, '/advent');
		trackShareClick('nagi', 'thread' as never, '/thread/[did]/[rkey]');
		trackShareClick('share_sheet' as never, 'bot_now', '/feed');
		trackShareClick('nagi', 'advent', null);
		expect(send).not.toHaveBeenCalled();
	});

	it.each([
		{ doNotTrack: '1' },
		{ websiteId: '' },
		{ origin: 'https://nagi-client-git-branch.vercel.app' },
	])('Umamiの送信条件を満たさなければ送らない: %o', (options) => {
		const send = mockTracker(options);
		trackShareClick('copy_link', 'name_card', '/profile/[did]');
		expect(send).not.toHaveBeenCalled();
	});
});

describe('英語で見ている人のシェアURL（SEO-07）', () => {
	it('英語なら lang=en を付け、日本語なら変えない', () => {
		const url = 'https://nagi.suibari.com/thread/did:plc:abc/3k';
		expect(withShareLang(url, 'ja')).toBe(url);
		expect(withShareLang(url, 'en')).toBe(`${url}?lang=en`);
		expect(withShareLang('https://nagi.suibari.com/profile/x?a=1', 'en')).toBe(
			'https://nagi.suibari.com/profile/x?a=1&lang=en',
		);
	});

	it('ふりかえりとおみくじのシェアURLにも付ける', () => {
		const origin = 'https://nagi.suibari.com';
		expect(wrappedShareUrl(origin, 'did:plc:abc', 2026, 'en')).toBe(
			'https://nagi.suibari.com/wrapped/did%3Aplc%3Aabc/2026?lang=en',
		);
		expect(wrappedShareUrl(origin, 'did:plc:abc', 2026)).toBe(
			'https://nagi.suibari.com/wrapped/did%3Aplc%3Aabc/2026',
		);
		expect(omikujiShareUrl(origin, 'did:plc:abc', 2027, 'en')).toBe(
			'https://nagi.suibari.com/hatsunagi/did%3Aplc%3Aabc?year=2027&lang=en',
		);
		expect(omikujiShareUrl(origin, 'did:plc:abc', 2027)).toBe(
			'https://nagi.suibari.com/hatsunagi/did%3Aplc%3Aabc?year=2027',
		);
	});
});

describe('ふりかえりのシェアの文（SEASON-07）', () => {
	it('表示名で「{displayName}の{year}年のふりかえり」にし、ハンドルは使わない', () => {
		expect(ja.wrappedShareText({ name: 'ありす', year: 2026 })).toBe('ありすの2026年のふりかえり');
		expect(en.wrappedShareText({ name: 'ありす', year: 2026 })).toBe("ありす's 2026 on Nagi");
		expect(ja.wrappedShareText({ name: ' あり\nす ', year: 2026 })).toBe(
			'あり すの2026年のふりかえり',
		);
	});

	it.each([undefined, '', '   '])('表示名が空（%j）なら名前なしの文にする', (name) => {
		expect(ja.wrappedShareText({ name, year: 2026 })).toBe('Nagiの2026年のふりかえり');
		expect(en.wrappedShareText({ name, year: 2026 })).toBe('My 2026 on Nagi');
	});
});
