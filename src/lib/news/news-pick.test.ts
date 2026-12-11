import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => {
	class ApiRequestError extends Error {
		constructor(
			public readonly status: number,
			public readonly code: string | undefined,
			message: string,
			public readonly body: Record<string, unknown> = {},
		) {
			super(message);
		}
	}
	return {
		ApiRequestError,
		getNewsSubmissionPreview: vi.fn(),
		requestNewsReview: vi.fn(),
	};
});
const records = vi.hoisted(() => ({ createNewsRecord: vi.fn(), deleteOwnNews: vi.fn() }));
vi.mock('$lib/api/appview', () => api);
vi.mock('$lib/atproto/records', () => records);

import { NewsPick, NewsPickError } from './news-pick.svelte';

const URL_A = 'https://example.com/a';
const URL_B = 'https://example.com/b';
const preview = (url: string) => ({
	articleId: `user:${url}`,
	url,
	title: 'Title',
	sourceName: 'Example',
	sourceUrl: 'https://example.com',
});
const OWN = { uri: 'at://did:plc:me/com.suibari.nagi.news/1', cid: 'cid-own' };
const EXISTING = { uri: 'at://did:plc:other/com.suibari.nagi.news/9', cid: 'cid-existing' };
const duplicate = (existing?: typeof EXISTING) =>
	new api.ApiRequestError(409, 'duplicate_news', 'dup', existing ? { existing } : {});
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
	vi.clearAllMocks();
	api.getNewsSubmissionPreview.mockImplementation(async (url: string) => preview(url));
	api.requestNewsReview.mockResolvedValue({ status: 'approved' });
	records.createNewsRecord.mockResolvedValue({ data: OWN });
	records.deleteOwnNews.mockResolvedValue(undefined);
});

describe('NewsPick', () => {
	it('creates nothing until the post is sent', async () => {
		const pick = new NewsPick();
		await pick.enable(URL_A);
		expect(pick.ready).toBe(true);
		pick.disable();
		pick.clear();
		expect(records.createNewsRecord).not.toHaveBeenCalled();
		expect(api.requestNewsReview).not.toHaveBeenCalled();
	});

	it('creates and submits the news when resolved', async () => {
		const pick = new NewsPick();
		await pick.enable(URL_A);
		await expect(pick.resolve()).resolves.toEqual(OWN);
		expect(records.createNewsRecord).toHaveBeenCalledWith(preview(URL_A));
		expect(api.requestNewsReview).toHaveBeenCalledWith(OWN);
	});

	it('quotes the existing news for an added article', async () => {
		api.getNewsSubmissionPreview.mockRejectedValue(duplicate(EXISTING));
		const pick = new NewsPick();
		await pick.enable(URL_A);
		expect(pick.ready).toBe(true);
		await expect(pick.resolve()).resolves.toEqual(EXISTING);
		expect(records.createNewsRecord).not.toHaveBeenCalled();
	});

	it('turns off when the AppView does not return the existing news', async () => {
		api.getNewsSubmissionPreview.mockRejectedValue(duplicate());
		const pick = new NewsPick();
		await pick.enable(URL_A);
		expect(pick.active).toBe(false);
		expect(pick.failure).toBe('duplicate');
	});

	it('ignores a preview that arrives after the toggle is turned off', async () => {
		let finish: (value: unknown) => void = () => undefined;
		api.getNewsSubmissionPreview.mockReturnValue(new Promise((resolve) => (finish = resolve)));
		const pick = new NewsPick();
		const loading = pick.enable(URL_A);
		pick.disable();
		finish(preview(URL_A));
		await loading;
		expect(pick.active).toBe(false);
		expect(pick.preview).toBeUndefined();
	});

	it('ignores a preview for a URL that was replaced', async () => {
		let finish: (value: unknown) => void = () => undefined;
		api.getNewsSubmissionPreview
			.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
			.mockResolvedValueOnce(preview(URL_B));
		const pick = new NewsPick();
		const first = pick.enable(URL_A);
		await pick.enable(URL_B);
		finish(preview(URL_A));
		await first;
		expect(pick.url).toBe(URL_B);
		expect(pick.preview?.url).toBe(URL_B);
	});

	it('turns off on the daily limit and reuses the created record next time', async () => {
		api.requestNewsReview.mockRejectedValueOnce(
			new api.ApiRequestError(429, 'news_daily_limit', 'limit'),
		);
		const pick = new NewsPick();
		await pick.enable(URL_A);
		await expect(pick.resolve()).rejects.toBeInstanceOf(NewsPickError);
		expect(pick.active).toBe(false);
		expect(pick.failure).toBe('limit');

		await pick.enable(URL_A);
		expect(api.getNewsSubmissionPreview).toHaveBeenCalledTimes(1);
		await expect(pick.resolve()).resolves.toEqual(OWN);
		expect(records.createNewsRecord).toHaveBeenCalledTimes(1);
	});

	it('deletes an unsubmitted record when the post goes out without news', async () => {
		api.requestNewsReview.mockRejectedValueOnce(new Error('network'));
		const pick = new NewsPick();
		await pick.enable(URL_A);
		await expect(pick.resolve()).rejects.toThrow();
		await pick.discardCreated();
		expect(records.deleteOwnNews).toHaveBeenCalledWith(OWN.uri, OWN.cid);
	});

	it('quotes the existing news when someone added it first', async () => {
		api.requestNewsReview.mockRejectedValueOnce(duplicate(EXISTING));
		const pick = new NewsPick();
		await pick.enable(URL_A);
		await expect(pick.resolve()).resolves.toEqual(EXISTING);
		await settle();
		expect(records.deleteOwnNews).toHaveBeenCalledWith(OWN.uri, OWN.cid);
	});

	it('does not create the news again after the post itself failed', async () => {
		const pick = new NewsPick();
		await pick.enable(URL_A);
		await pick.resolve();
		await expect(pick.resolve()).resolves.toEqual(OWN);
		expect(records.createNewsRecord).toHaveBeenCalledTimes(1);
		expect(api.requestNewsReview).toHaveBeenCalledTimes(1);
	});

	it('reports permission errors', async () => {
		api.getNewsSubmissionPreview.mockRejectedValue(
			new api.ApiRequestError(403, 'forbidden', 'denied'),
		);
		const pick = new NewsPick();
		await pick.enable(URL_A);
		expect(pick.failure).toBe('permission');
	});
});
