import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '$lib/api/appview';
import { setLocalePreference } from '$lib/i18n/i18n.svelte';
import { Feed } from './feed.svelte';
import { FeedGuidanceError, feedLoadFailure } from './load-failure';

vi.mock('$lib/i18n/postTranslations.svelte', () => ({
	postTranslations: { prepare: vi.fn() },
}));

const NAGI =
	'投稿を読み込めませんでした。Nagiのサーバーに接続できないため、時間をおいて、もう一度お試しください。';

beforeEach(() => {
	setLocalePreference('ja');
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('feedLoadFailure（FEED-32）', () => {
	it('Nagiのサーバーに接続できなければ、名指ししてリンクを添える', () => {
		for (const error of [
			new TypeError('Failed to fetch'),
			new ApiRequestError(503, undefined, 'Request failed (503)'),
			new ApiRequestError(502, 'UpstreamFailure', 'x', {}, undefined, true),
		])
			expect(feedLoadFailure(error)).toMatchObject({ message: NAGI, statusLink: true });
	});

	it('決めきれない失敗・利用者のサーバー・拒否・認証には、リンクを添えない', () => {
		for (const error of [
			new ApiRequestError(503, undefined, 'x', {}, undefined, true),
			Object.assign(new TypeError('Failed to fetch'), {
				request: { url: 'https://pds.example.com/xrpc/x' },
			}),
			new ApiRequestError(400, 'InvalidRequest', 'Bad cursor'),
			new ApiRequestError(401, 'InvalidToken', 'expired'),
			new Error('Authentication required'),
		]) {
			const failure = feedLoadFailure(error);
			expect(failure).toMatchObject({ statusLink: false });
			expect((failure as { message: string }).message).toMatch(/^投稿を読み込めませんでした。/);
			expect((failure as { message: string }).message).not.toContain(error.message);
		}
	});

	it('オフラインにはリンクを添えない', () => {
		vi.stubGlobal('navigator', { onLine: false });
		expect(feedLoadFailure(new TypeError('Failed to fetch'))).toMatchObject({ statusLink: false });
	});

	it('回数制限とホームの権限の案内は、分類の文言で上書きしない', () => {
		expect(feedLoadFailure(new ApiRequestError(429, undefined, '制限中です'))).toBe('制限中です');
		expect(feedLoadFailure(new FeedGuidanceError('権限を更新'))).toBe('権限を更新');
	});

	it('初回と無限スクロールの失敗に使い、成功した読み込みで消す', async () => {
		let result: 'ok' | 'fail' = 'fail';
		const feed = new Feed(async () => {
			if (result === 'fail') throw new TypeError('Failed to fetch');
			return { items: [], cursor: 'next', hasMore: true };
		});
		await feed.load();
		expect(feed.error).toMatchObject({ message: NAGI, statusLink: true });
		result = 'ok';
		await feed.load();
		expect(feed.error).toBe('');
		result = 'fail';
		await feed.loadMore();
		expect(feed.error).toMatchObject({ message: NAGI, statusLink: true });
	});
});
