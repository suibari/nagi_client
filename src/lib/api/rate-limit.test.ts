import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { m } from '$lib/i18n/i18n.svelte';
import { ApiRequestError, ensureRecord, getPreferences, getProfiles, getTimeline } from './appview';
import {
	DEFAULT_WAIT_MS,
	JITTER_MS,
	MAX_WAIT_MS,
	parseRetryAfter,
	rateLimitWait,
	readRetryAfter,
	resumeAfterRateLimit,
} from './rate-limit';

const limited = (headers: Record<string, string> = {}, body: unknown = 'Too many requests') =>
	new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 429, headers });
const ok = () => Response.json({ items: [], hasMore: false });

describe('待ち時間（API-29）', () => {
	it('Retry-After の秒数と日時を読む', () => {
		const now = Date.parse('2026-12-16T00:00:00Z');
		const read = (value: string) => parseRetryAfter(new Headers({ 'retry-after': value }), now);
		expect(read('12')).toBe(12_000);
		expect(read('Wed, 16 Dec 2026 00:00:20 GMT')).toBe(20_000);
		expect(read('soon')).toBeUndefined();
		expect(parseRetryAfter(new Headers())).toBeUndefined();
	});

	it('ヘッダー、本文の retryAfterSeconds の順に使い、不正な値は無いものとする', () => {
		const header = new Headers({ 'retry-after': '12' });
		const broken = new Headers({ 'retry-after': 'soon' });
		expect(readRetryAfter(header, { retryAfterSeconds: 40 })).toBe(12_000);
		expect(readRetryAfter(new Headers(), { retryAfterSeconds: 40 })).toBe(40_000);
		expect(readRetryAfter(broken, { retryAfterSeconds: 40 })).toBe(40_000);
		expect(readRetryAfter(new Headers(), {})).toBeUndefined();
		for (const value of ['40', -1, NaN, Infinity, null])
			expect(readRetryAfter(new Headers(), { retryAfterSeconds: value })).toBeUndefined();
	});

	it('ばらつきを足し、長すぎる待ちと429以外は自動で待たない', () => {
		const error = (retryAfterMs?: number, status = 429) =>
			new ApiRequestError(status, undefined, '', {}, retryAfterMs);
		expect(rateLimitWait(error(10_000), () => 0)).toBe(10_000);
		expect(rateLimitWait(error(10_000), () => 1)).toBe(10_000 + JITTER_MS);
		expect(rateLimitWait(error(), () => 0)).toBe(DEFAULT_WAIT_MS);
		expect(rateLimitWait(error(MAX_WAIT_MS), () => 0)).toBe(MAX_WAIT_MS);
		expect(rateLimitWait(error(MAX_WAIT_MS + 1))).toBeUndefined();
		expect(rateLimitWait(error(undefined, 503))).toBeUndefined();
	});
});

describe('読み取りの再試行（API-29）', () => {
	const fetchHandler = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
	const account = (did: string) => ({ did, fetchHandler }) as unknown as OAuthSession;
	beforeEach(() => {
		vi.useFakeTimers();
		fetchHandler.mockReset();
		vi.stubGlobal('fetch', fetchHandler);
		session.set(account('did:plc:alice'));
	});
	afterEach(() => {
		session.set(null);
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('待ち時間が過ぎてから1回だけ読み直す', async () => {
		fetchHandler.mockResolvedValueOnce(limited({ 'retry-after': '20' })).mockResolvedValue(ok());
		const result = getTimeline();
		await vi.advanceTimersByTimeAsync(19_999);
		expect(fetchHandler).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1 + JITTER_MS);
		expect(await result).toEqual({ items: [], hasMore: false });
		expect(fetchHandler).toHaveBeenCalledTimes(2);
	});

	it.each([
		[
			'本文の秒数',
			{ error: 'RateLimitExceeded', message: 'Too many', retryAfterSeconds: 45 },
			45_000,
		],
		['どちらも無ければ30秒', 'Too many requests', DEFAULT_WAIT_MS],
	])('ヘッダーが読めないときに待つ長さ：%s', async (_name, body, wait) => {
		fetchHandler.mockResolvedValueOnce(limited({}, body)).mockResolvedValue(ok());
		const result = getTimeline();
		await vi.advanceTimersByTimeAsync(wait - 1);
		expect(fetchHandler).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1 + JITTER_MS);
		await result;
		expect(fetchHandler).toHaveBeenCalledTimes(2);
	});

	it('本文で1分より長く待つよう示されたら、自動では待たない', async () => {
		fetchHandler.mockImplementation(async () =>
			limited({}, { error: 'RateLimitExceeded', message: 'Too many', retryAfterSeconds: 3_600 }),
		);
		await expect(getTimeline()).rejects.toMatchObject({ message: m.rateLimited() });
		expect(fetchHandler).toHaveBeenCalledTimes(1);
	});

	it('2回目も429なら、案内の文言で失敗する', async () => {
		fetchHandler.mockImplementation(async () => limited({ 'retry-after': '1' }));
		const result = getTimeline().catch((error: unknown) => error);
		await vi.runAllTimersAsync();
		expect(await result).toMatchObject({ status: 429, message: m.rateLimited() });
		expect(fetchHandler).toHaveBeenCalledTimes(2);
	});

	it('機能ごとの回数制限は、その説明とコードを保つ', async () => {
		fetchHandler.mockImplementation(async () =>
			limited({ 'retry-after': '3600' }, { error: 'news_daily_limit', message: '1日3件までです' }),
		);
		await expect(getTimeline()).rejects.toMatchObject({
			code: 'news_daily_limit',
			message: '1日3件までです',
		});
		expect(fetchHandler).toHaveBeenCalledTimes(1);
	});

	it('書き込みと、呼び出し側が待つ取得は送り直さない', async () => {
		fetchHandler.mockImplementation(async () => limited({ 'retry-after': '1' }));
		await expect(ensureRecord('at://x', 'cid')).rejects.toMatchObject({ status: 429 });
		await expect(getProfiles(['did:plc:b'], { retryRateLimit: false })).rejects.toMatchObject({
			status: 429,
			retryAfterMs: 1_000,
		});
		expect(fetchHandler).toHaveBeenCalledTimes(2);
	});

	it('待つ間にアカウントが替わったら読み直さない', async () => {
		fetchHandler.mockImplementation(async () => limited({ 'retry-after': '1' }));
		const result = getPreferences().catch((error: unknown) => error);
		await vi.advanceTimersByTimeAsync(0);
		session.set(account('did:plc:bob'));
		await vi.runAllTimersAsync();
		expect(await result).toMatchObject({ status: 429 });
		expect(fetchHandler).toHaveBeenCalledTimes(1);
	});
});

describe('続きからの再開（PROFILE-20）', () => {
	const busy = (retryAfterMs?: number) =>
		new ApiRequestError(429, 'rate_limited', 'busy', {}, retryAfterMs);
	beforeEach(() => {
		vi.useFakeTimers();
		vi.spyOn(Math, 'random').mockReturnValue(0);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('429 なら示された時間だけ待って同じ処理を続け、待っていることを知らせる', async () => {
		const run = vi.fn().mockRejectedValueOnce(busy(5_000)).mockResolvedValue('ok');
		const waits: boolean[] = [];
		const result = resumeAfterRateLimit(run, { onWaiting: (waiting) => waits.push(waiting) });
		await vi.advanceTimersByTimeAsync(4_999);
		expect(run).toHaveBeenCalledTimes(1);
		expect(waits).toEqual([true]);
		await vi.advanceTimersByTimeAsync(1);
		await expect(result).resolves.toBe('ok');
		expect(waits).toEqual([true, false]);
	});

	it('3回待っても429なら失敗にする', async () => {
		const run = vi.fn().mockRejectedValue(busy());
		const result = expect(resumeAfterRateLimit(run)).rejects.toMatchObject({ status: 429 });
		await vi.advanceTimersByTimeAsync(3 * DEFAULT_WAIT_MS);
		await result;
		expect(run).toHaveBeenCalledTimes(4);
	});

	it('429 以外は待たない', async () => {
		const run = vi.fn().mockRejectedValue(new ApiRequestError(403, undefined, 'denied'));
		await expect(resumeAfterRateLimit(run)).rejects.toMatchObject({ status: 403 });
		expect(run).toHaveBeenCalledTimes(1);
	});

	it('待つ間に対象が変わったら、続きを試さない', async () => {
		const run = vi.fn().mockRejectedValue(busy());
		let active = true;
		const result = expect(resumeAfterRateLimit(run, { active: () => active })).rejects.toThrow();
		await vi.advanceTimersByTimeAsync(0);
		active = false;
		await vi.advanceTimersByTimeAsync(DEFAULT_WAIT_MS);
		await result;
		expect(run).toHaveBeenCalledTimes(1);
	});
});
