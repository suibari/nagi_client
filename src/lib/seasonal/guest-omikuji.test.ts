import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	clearGuestOmikuji,
	GuestOmikuji,
	GUEST_OMIKUJI_POLL_LIMIT_MS,
	GUEST_OMIKUJI_POLL_MS,
	GUEST_OMIKUJI_RETRY_MS,
	isOmikujiPaper,
} from './guest-omikuji.svelte';
import type { OmikujiPaperView } from '$lib/api/types';

const DEVICE = 'nagi.guest-omikuji.device.v1';
const PAPER = 'nagi.guest-omikuji.paper.v1';
const paper = (commentStatus: OmikujiPaperView['commentStatus']): OmikujiPaperView => ({
	year: 2027,
	title: '合成大吉',
	items: [{ key: 'wish', labelJa: '願望', labelEn: 'Wishes' }],
	...(commentStatus === 'ready' ? { commentJa: '合成の解説', commentEn: 'Synthetic' } : {}),
	commentStatus,
});
const ok = (status: OmikujiPaperView['commentStatus']) => () =>
	Promise.resolve(Response.json({ paper: paper(status) }));
const fail =
	(status: number, body: object = {}) =>
	() =>
		Promise.resolve(Response.json(body, { status }));

describe('ゲストのおみくじ（SEASON-29）', () => {
	const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
	let store: Map<string, string>;
	const tokens = () =>
		fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).deviceToken as string);

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2027-01-02T10:00:00+09:00'));
		store = new Map();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => void store.set(key, value),
			removeItem: (key: string) => void store.delete(key),
		});
		fetchMock.mockReset();
		vi.stubGlobal('fetch', fetchMock);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	async function drawn(status: OmikujiPaperView['commentStatus']) {
		fetchMock.mockImplementationOnce(ok(status));
		const guest = new GuestOmikuji();
		guest.open(2027);
		guest.reveal(await guest.draw());
		return guest;
	}

	it('開いただけでは何も送らず、何も保存しない', () => {
		new GuestOmikuji().open(2027);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(store.size).toBe(0);
	});

	it('同じ端末トークンで4秒ごとに聞き直し、ready になったら保存して止める', async () => {
		const guest = await drawn('writing');
		expect(guest.shown?.commentStatus).toBe('writing');
		fetchMock.mockImplementationOnce(ok('writing')).mockImplementationOnce(ok('ready'));
		await vi.advanceTimersByTimeAsync(GUEST_OMIKUJI_POLL_MS - 1);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1 + GUEST_OMIKUJI_POLL_MS);
		expect(guest.paper?.commentJa).toBe('合成の解説');
		expect(guest.waiting).toBe(false);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetchMock).toHaveBeenCalledTimes(3);
		expect(new Set(tokens()).size).toBe(1);
		expect(tokens()[0]).toMatch(/^[0-9a-f]{64}$/);
		expect(tokens()[0]).toBe(store.get(DEVICE));

		// 開き直しても、保存した紙を出すだけで呼ばない。
		const again = new GuestOmikuji();
		again.open(2027);
		expect(again.paper).toEqual(paper('ready'));
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetchMock).toHaveBeenCalledTimes(3);
	});

	it('解説を待つ途中で離れても、開き直すと同じ紙で待つのを再開する', async () => {
		const guest = await drawn('writing');
		guest.close();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		fetchMock.mockImplementationOnce(ok('ready'));
		const again = new GuestOmikuji();
		again.open(2027);
		expect(again.paper?.title).toBe('合成大吉');
		await vi.advanceTimersByTimeAsync(GUEST_OMIKUJI_POLL_MS);
		expect(again.paper?.commentStatus).toBe('ready');
		expect(new Set(tokens()).size).toBe(1);
	});

	it('10分で聞き直しをやめ、頼み直すと再開する', async () => {
		const guest = await drawn('writing');
		fetchMock.mockImplementation(ok('writing'));
		await vi.advanceTimersByTimeAsync(GUEST_OMIKUJI_POLL_LIMIT_MS);
		expect(guest.waiting).toBe(false);
		expect(guest.shown?.commentStatus).toBe('failed');
		const count = fetchMock.mock.calls.length;
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetchMock).toHaveBeenCalledTimes(count);
		fetchMock.mockImplementation(ok('ready'));
		guest.waitForComment(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(guest.paper?.commentStatus).toBe('ready');
	});

	it('書けなかった紙は自動では頼み直さず、10分後の時刻を覚える', async () => {
		const guest = await drawn('failed');
		const at = Date.now() + GUEST_OMIKUJI_RETRY_MS;
		expect(guest.retryAt).toBe(at);
		await vi.advanceTimersByTimeAsync(GUEST_OMIKUJI_RETRY_MS * 2);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const again = new GuestOmikuji();
		again.open(2027);
		expect(again.retryAt).toBe(at);
	});

	it('聞き直しの通信の失敗では待ち続け、429は言われた時間だけ空ける', async () => {
		const guest = await drawn('writing');
		fetchMock
			.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
			.mockImplementationOnce(fail(429, { error: 'RateLimitExceeded', retryAfterSeconds: 60 }))
			.mockImplementationOnce(ok('ready'));
		await vi.advanceTimersByTimeAsync(GUEST_OMIKUJI_POLL_MS * 2);
		expect(fetchMock).toHaveBeenCalledTimes(3);
		await vi.advanceTimersByTimeAsync(59_999);
		expect(fetchMock).toHaveBeenCalledTimes(3);
		await vi.advanceTimersByTimeAsync(1);
		expect(guest.paper?.commentStatus).toBe('ready');
	});

	it('期間が終わったら聞き直しをやめる', async () => {
		const guest = await drawn('writing');
		fetchMock.mockImplementation(fail(403, { error: 'Closed' }));
		await vi.advanceTimersByTimeAsync(GUEST_OMIKUJI_POLL_MS * 3);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(guest.closed).toBe(true);
		expect(guest.paper?.title).toBe('合成大吉');
	});

	it('1月16日以降は紙だけを出し、解説を頼まない', async () => {
		await drawn('writing').then((guest) => guest.close());
		vi.setSystemTime(new Date('2027-01-16T00:00:00+09:00'));
		const guest = new GuestOmikuji();
		guest.open(2027);
		expect(guest.paper?.title).toBe('合成大吉');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(guest.closed).toBe(true);
	});

	it('引けなかったときは紙を保存しない', async () => {
		for (const response of [
			fail(403, { error: 'Closed' }),
			fail(429, { error: 'RateLimitExceeded', retryAfterSeconds: 300 }),
			() => Promise.resolve(Response.json({ paper: { title: '' } })),
		]) {
			fetchMock.mockImplementationOnce(response);
			await expect(new GuestOmikuji().draw()).rejects.toThrow();
		}
		expect(store.has(PAPER)).toBe(false);
	});

	it('別の年の紙と壊れた紙は出さない', async () => {
		await drawn('ready');
		const guest = new GuestOmikuji();
		guest.open(2028);
		expect(guest.paper).toBeUndefined();
		store.set(PAPER, '{"paper":{"year":2027}}');
		guest.open(2027);
		expect(guest.paper).toBeUndefined();
	});

	it('保存できない端末でも、開いているあいだは同じトークンで聞き直す', async () => {
		vi.stubGlobal('localStorage', {
			getItem: () => null,
			setItem: () => {
				throw new Error('blocked');
			},
		});
		const guest = await drawn('writing');
		expect(guest.saved).toBe(false);
		fetchMock.mockImplementationOnce(ok('ready'));
		await vi.advanceTimersByTimeAsync(GUEST_OMIKUJI_POLL_MS);
		expect(new Set(tokens()).size).toBe(1);
	});

	it('全データ削除で紙とトークンを消す', async () => {
		await drawn('ready');
		clearGuestOmikuji();
		expect(store.size).toBe(0);
	});

	it('紙の形を確かめる', () => {
		expect(isOmikujiPaper(paper('ready'))).toBe(true);
		expect(isOmikujiPaper({ ...paper('ready'), commentStatus: 'unknown' })).toBe(false);
		expect(isOmikujiPaper({ ...paper('ready'), items: [null] })).toBe(false);
		expect(isOmikujiPaper(null)).toBe(false);
	});
});
