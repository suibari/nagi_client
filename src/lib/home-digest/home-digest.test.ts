import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get, writable } from 'svelte/store';
vi.mock('$lib/api/appview', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/appview')>()),
	getHomeDigest: vi.fn(),
	ackHomeDigest: vi.fn(),
}));
const diagMock = vi.hoisted(() => ({ report: vi.fn() }));
vi.mock('./diagnostics', () => ({ reportHomeDigestDiagnostic: diagMock.report }));
const oauthMock = vi.hoisted(() => ({
	manualSignOut: undefined as ((did: string) => void) | undefined,
}));
vi.mock('$lib/oauth/session.svelte', () => ({
	session: writable<{ did: string } | undefined>(),
	oauthReady: writable(false),
	onManualSignOut: (listener: (did: string) => void) => {
		oauthMock.manualSignOut = listener;
		return () => {
			oauthMock.manualSignOut = undefined;
		};
	},
}));
import { ackHomeDigest, ApiRequestError, getHomeDigest } from '$lib/api/appview';
import type { HomeDigest } from '$lib/api/types';
import { session, oauthReady } from '$lib/oauth/session.svelte';
import { adoptFeatureSwitches, resetFeatureSwitches } from '$lib/preferences/feature-switches';
import {
	homeDigest,
	pickSidebarFeature,
	requestHomeDigestRefresh,
	startHomeDigestNotice,
} from './home-digest.svelte';
import { homeDigestUnread } from './notice';

const digest = (id: string): HomeDigest => ({
	digestId: id,
	coveredFrom: '2026-12-23T00:00:00Z',
	coveredUntil: '2026-12-23T09:00:00Z',
	items: [
		{
			section: 'main',
			uri: 'at://did:plc:a/com.suibari.nagi.post/1',
			postCount: 1,
			authorCount: 1,
			heavy: false,
			rare: false,
		},
	],
});

let stop: (() => void) | undefined;
let listeners: Record<string, (event?: unknown) => void>;
let windowListeners: Record<string, (event?: unknown) => void>;
let docHidden = false;
let swListeners: Record<string, (event: MessageEvent) => void>;
beforeEach(() => {
	vi.useFakeTimers();
	vi.mocked(getHomeDigest).mockReset();
	vi.mocked(ackHomeDigest).mockReset();
	diagMock.report.mockReset();
	docHidden = false;
	(session as ReturnType<typeof writable>).set({ did: 'alice' });
	(oauthReady as ReturnType<typeof writable>).set(false);
	listeners = {};
	windowListeners = {};
	swListeners = {};
	vi.stubGlobal('document', {
		get hidden() {
			return docHidden;
		},
		addEventListener: vi.fn((name: string, fn: () => void) => (listeners[name] = fn)),
		removeEventListener: vi.fn(),
	});
	vi.stubGlobal('window', {
		addEventListener: vi.fn((name: string, fn: () => void) => (windowListeners[name] = fn)),
		removeEventListener: vi.fn(),
	});
	vi.stubGlobal('navigator', {
		serviceWorker: {
			addEventListener: vi.fn(
				(name: string, fn: (event: MessageEvent) => void) => (swListeners[name] = fn),
			),
			removeEventListener: vi.fn(),
		},
	});
});
afterEach(() => {
	stop?.();
	stop = undefined;
	resetFeatureSwitches();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

async function started() {
	(oauthReady as ReturnType<typeof writable>).set(true);
	stop = startHomeDigestNotice();
	await vi.advanceTimersByTimeAsync(0);
}

// FEED-33・UI-30
describe('home digest notice', () => {
	it('fetches at sign-in, on return, on focus, on the home tab, on push and periodically (FEED-33)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: digest('d1') });
		await started();
		expect(homeDigest.digest?.digestId).toBe('d1');
		expect(get(homeDigestUnread)).toBe(1);

		// 60秒スロットル中は復帰・フォーカス・ホームタブで取り直さない。
		listeners.visibilitychange();
		windowListeners.focus();
		requestHomeDigestRefresh('home-tab');
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(61_000);
		listeners.visibilitychange();
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(61_000);
		windowListeners.focus();
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(3);

		await vi.advanceTimersByTimeAsync(61_000);
		requestHomeDigestRefresh('home-tab');
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(4);

		// Pushはスロットルなしで即時。
		swListeners.message({ data: { type: 'other' } } as MessageEvent);
		swListeners.message({ data: { type: 'nagi:push' } } as MessageEvent);
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(5);

		// 定期取得は表示中のみ5分間隔。
		await vi.advanceTimersByTimeAsync(5 * 60_000);
		expect(getHomeDigest).toHaveBeenCalledTimes(6);
		docHidden = true;
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(getHomeDigest).toHaveBeenCalledTimes(6);
		docHidden = false;
		listeners.visibilitychange();
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(7);
	});

	it('retries 15s after a first failure, but not after an authorization failure (FEED-33)', async () => {
		vi.mocked(getHomeDigest).mockRejectedValueOnce(new ApiRequestError(500, undefined, 'boom'));
		await started();
		expect(getHomeDigest).toHaveBeenCalledTimes(1);
		windowListeners.focus();
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(15_000);
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: digest('d1') });
		windowListeners.focus();
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(2);
		expect(homeDigest.digest?.digestId).toBe('d1');
	});

	it('separates authorization failures from other failures and does not short-retry them (SEO-21)', async () => {
		vi.mocked(getHomeDigest).mockRejectedValue(new ApiRequestError(403, undefined, 'scope'));
		await started();
		expect(diagMock.report).toHaveBeenCalledWith({
			event: 'fetch',
			trigger: 'viewer',
			result: 'unauthorized',
		});
		await vi.advanceTimersByTimeAsync(15_000);
		windowListeners.focus();
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(1);
		expect(diagMock.report).toHaveBeenCalledWith({
			event: 'skipped',
			trigger: 'focus',
			reason: 'throttled',
		});
		await vi.advanceTimersByTimeAsync(46_000);
		windowListeners.focus();
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(2);
	});

	it('records why a fetch did not fire, without personal data, and dedupes for 30 minutes (SEO-21)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: digest('d1') });
		await started();
		diagMock.report.mockClear();
		listeners.visibilitychange();
		listeners.visibilitychange();
		windowListeners.focus();
		await vi.advanceTimersByTimeAsync(0);
		const calls = diagMock.report.mock.calls.map(([d]) => d);
		expect(calls).toEqual([
			{ event: 'skipped', trigger: 'visibility', reason: 'throttled' },
			{ event: 'skipped', trigger: 'focus', reason: 'throttled' },
		]);
		expect(JSON.stringify(calls)).not.toContain('alice');
		expect(JSON.stringify(calls)).not.toContain('d1');
	});

	it('treats an AppView without the endpoint as no digest (API-49)', async () => {
		vi.mocked(getHomeDigest).mockRejectedValue(new ApiRequestError(501, undefined, 'nope'));
		await started();
		expect(homeDigest.digest).toBeUndefined();
		expect(get(homeDigestUnread)).toBe(0);
	});

	it('keeps the shown digest when a refetch returns none, and replaces it with a new one (FEED-33)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: digest('d1') });
		await started();
		expect(homeDigest.digest?.digestId).toBe('d1');
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: undefined });
		await vi.advanceTimersByTimeAsync(61_000);
		listeners.visibilitychange();
		await vi.advanceTimersByTimeAsync(0);
		expect(homeDigest.digest?.digestId).toBe('d1');
		expect(get(homeDigestUnread)).toBe(1);
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: digest('d2') });
		await vi.advanceTimersByTimeAsync(61_000);
		listeners.visibilitychange();
		await vi.advanceTimersByTimeAsync(0);
		expect(homeDigest.digest?.digestId).toBe('d2');
	});

	it('keeps the shown digest when a refetch hits an AppView without the endpoint (FEED-33)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: digest('d1') });
		await started();
		vi.mocked(getHomeDigest).mockRejectedValue(new ApiRequestError(501, undefined, 'nope'));
		await vi.advanceTimersByTimeAsync(61_000);
		listeners.visibilitychange();
		await vi.advanceTimersByTimeAsync(0);
		expect(homeDigest.digest?.digestId).toBe('d1');
		expect(get(homeDigestUnread)).toBe(1);
	});

	it('hides but keeps the digest while the session is temporarily gone (FEED-33)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: digest('d1') });
		await started();
		(session as ReturnType<typeof writable>).set(undefined as unknown as { did: string });
		await vi.advanceTimersByTimeAsync(0);
		expect(homeDigest.digest).toBeUndefined();
		expect(get(homeDigestUnread)).toBe(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(1);
		// 同じアカウントで戻り、再取得が空でも保持していたまとめを出し直す。
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: undefined });
		(session as ReturnType<typeof writable>).set({ did: 'alice' });
		await vi.advanceTimersByTimeAsync(0);
		expect(homeDigest.digest?.digestId).toBe('d1');
		expect(get(homeDigestUnread)).toBe(1);
	});

	it('drops the digest when the account changes (FEED-33)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: digest('d1') });
		await started();
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: undefined });
		(session as ReturnType<typeof writable>).set({ did: 'bob' });
		await vi.advanceTimersByTimeAsync(0);
		expect(homeDigest.digest).toBeUndefined();
		expect(get(homeDigestUnread)).toBe(0);
	});

	it('keeps the shown digest when a refetch fails (FEED-33)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: digest('d1') });
		await started();
		vi.mocked(getHomeDigest).mockRejectedValue(new ApiRequestError(500, undefined, 'boom'));
		await vi.advanceTimersByTimeAsync(61_000);
		listeners.visibilitychange();
		await vi.advanceTimersByTimeAsync(0);
		expect(homeDigest.digest?.digestId).toBe('d1');
		expect(get(homeDigestUnread)).toBe(1);
	});

	it('drops the digest on manual sign-out, unlike a temporary session loss (FEED-33)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: digest('d1') });
		await started();
		oauthMock.manualSignOut?.('alice');
		expect(homeDigest.digest).toBeUndefined();
		expect(get(homeDigestUnread)).toBe(0);
		// 同じアカウントで戻っても、保持していないので空の再取得では戻らない。
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: undefined });
		(session as ReturnType<typeof writable>).set(undefined as unknown as { did: string });
		(session as ReturnType<typeof writable>).set({ did: 'alice' });
		await vi.advanceTimersByTimeAsync(0);
		expect(homeDigest.digest).toBeUndefined();
	});

	it('does not fetch while the switch is off (PROFILE-26)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: digest('d1') });
		await started();
		adoptFeatureSwitches({ featureSwitches: { homeDigest: false } });
		await vi.advanceTimersByTimeAsync(0);
		expect(homeDigest.digest).toBeUndefined();
		expect(get(homeDigestUnread)).toBe(0);
		listeners.visibilitychange();
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(1);
	});
});

// FEED-34
describe('acknowledging', () => {
	it('closes the digest and clears the dot', async () => {
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: digest('d1') });
		vi.mocked(ackHomeDigest).mockResolvedValue(undefined as never);
		await started();
		await homeDigest.ack();
		expect(ackHomeDigest).toHaveBeenCalledWith(
			expect.objectContaining({ digestId: 'd1', coveredUntil: '2026-12-23T09:00:00Z' }),
		);
		expect(homeDigest.digest).toBeUndefined();
		expect(get(homeDigestUnread)).toBe(0);
	});

	it('reloads and tells the user when the digest was rebuilt', async () => {
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: digest('d1') });
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: digest('d2') });
		vi.mocked(ackHomeDigest).mockRejectedValue(
			new ApiRequestError(409, 'home_digest_updated', 'updated'),
		);
		await started();
		await homeDigest.ack();
		expect(homeDigest.digest?.digestId).toBe('d2');
		expect(homeDigest.replaced).toBe(true);
		expect(get(homeDigestUnread)).toBe(1);
	});

	it('closes when the digest was rebuilt and then gone (FEED-34)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: digest('d1') });
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: undefined });
		vi.mocked(ackHomeDigest).mockRejectedValue(
			new ApiRequestError(409, 'home_digest_updated', 'updated'),
		);
		await started();
		await homeDigest.ack();
		expect(homeDigest.digest).toBeUndefined();
		expect(homeDigest.replaced).toBe(false);
		expect(get(homeDigestUnread)).toBe(0);
	});

	it('keeps the digest without the replaced notice when reloading after 409 fails (FEED-34)', async () => {
		vi.mocked(getHomeDigest).mockResolvedValueOnce({ digest: digest('d1') });
		vi.mocked(getHomeDigest).mockRejectedValueOnce(new ApiRequestError(500, undefined, 'boom'));
		vi.mocked(ackHomeDigest).mockRejectedValue(
			new ApiRequestError(409, 'home_digest_updated', 'updated'),
		);
		await started();
		await homeDigest.ack();
		expect(homeDigest.digest?.digestId).toBe('d1');
		expect(homeDigest.replaced).toBe(false);
		expect(homeDigest.ackFailed).toBe(true);
		expect(get(homeDigestUnread)).toBe(1);
	});

	it('keeps the digest open when the request fails', async () => {
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: digest('d1') });
		vi.mocked(ackHomeDigest).mockRejectedValue(new ApiRequestError(500, undefined, 'boom'));
		await started();
		await homeDigest.ack();
		expect(homeDigest.digest?.digestId).toBe('d1');
		expect(homeDigest.ackFailed).toBe(true);
		expect(homeDigest.acking).toBe(false);
	});
});

// FEED-33（右ペイン）
describe('pickSidebarFeature', () => {
	it('shows the digest whenever one is unacknowledged, even if radio and news are newer', () => {
		expect(
			pickSidebarFeature({
				digest: '2026-12-23T09:00:00Z',
				radio: '2026-12-23T10:00:00Z',
				news: '2026-12-23T11:00:00Z',
			}),
		).toBe('digest');
		expect(pickSidebarFeature({ digest: '2026-12-23T09:00:00Z' })).toBe('digest');
	});

	it('shows the newer of radio and news when there is no digest', () => {
		expect(
			pickSidebarFeature({ radio: '2026-12-23T10:00:00Z', news: '2026-12-23T09:00:00Z' }),
		).toBe('radio');
		expect(
			pickSidebarFeature({ radio: '2026-12-23T09:00:00Z', news: '2026-12-23T10:00:00Z' }),
		).toBe('news');
		expect(pickSidebarFeature({})).toBeUndefined();
	});

	it('prefers radio on the same time', () => {
		const t = '2026-12-23T09:00:00Z';
		expect(pickSidebarFeature({ radio: t, news: t })).toBe('radio');
	});
});
