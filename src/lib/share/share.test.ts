import { afterEach, describe, expect, it, vi } from 'vitest';
import { blueskyShareUrl, shareBody, trackShareClick, xShareUrl } from './share';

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
		trackShareClick('share_sheet' as never, 'bot_now', '/feed');
		trackShareClick('nagi', 'news' as never, '/advent');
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
