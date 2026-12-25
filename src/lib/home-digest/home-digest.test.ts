import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get, writable } from 'svelte/store';
vi.mock('$lib/api/appview', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/appview')>()),
	getHomeDigest: vi.fn(),
	ackHomeDigest: vi.fn(),
}));
vi.mock('$lib/oauth/session.svelte', () => ({
	session: writable<{ did: string } | undefined>(),
	oauthReady: writable(false),
}));
import { ackHomeDigest, ApiRequestError, getHomeDigest } from '$lib/api/appview';
import type { HomeDigest } from '$lib/api/types';
import { session, oauthReady } from '$lib/oauth/session.svelte';
import { adoptFeatureSwitches, resetFeatureSwitches } from '$lib/preferences/feature-switches';
import { homeDigest, pickSidebarFeature, startHomeDigestNotice } from './home-digest.svelte';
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
let swListeners: Record<string, (event: MessageEvent) => void>;
beforeEach(() => {
	vi.useFakeTimers();
	vi.mocked(getHomeDigest).mockReset();
	vi.mocked(ackHomeDigest).mockReset();
	(session as ReturnType<typeof writable>).set({ did: 'alice' });
	(oauthReady as ReturnType<typeof writable>).set(false);
	listeners = {};
	swListeners = {};
	vi.stubGlobal('document', {
		hidden: false,
		addEventListener: vi.fn((name: string, fn: () => void) => (listeners[name] = fn)),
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
	it('fetches at sign-in, on return and on push, without polling', async () => {
		vi.mocked(getHomeDigest).mockResolvedValue({ digest: digest('d1') });
		await started();
		expect(homeDigest.digest?.digestId).toBe('d1');
		expect(get(homeDigestUnread)).toBe(1);
		await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
		expect(getHomeDigest).toHaveBeenCalledTimes(1);

		listeners.visibilitychange();
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(2);

		swListeners.message({ data: { type: 'other' } } as MessageEvent);
		swListeners.message({ data: { type: 'nagi:push' } } as MessageEvent);
		await vi.advanceTimersByTimeAsync(0);
		expect(getHomeDigest).toHaveBeenCalledTimes(3);
	});

	it('treats an AppView without the endpoint as no digest (API-49)', async () => {
		vi.mocked(getHomeDigest).mockRejectedValue(new ApiRequestError(501, undefined, 'nope'));
		await started();
		expect(homeDigest.digest).toBeUndefined();
		expect(get(homeDigestUnread)).toBe(0);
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
	it('shows the newest of digest, radio and news', () => {
		expect(
			pickSidebarFeature({
				digest: '2026-12-23T09:00:00Z',
				radio: '2026-12-23T08:00:00Z',
				news: '2026-12-23T07:00:00Z',
			}),
		).toBe('digest');
		expect(
			pickSidebarFeature({ digest: '2026-12-23T09:00:00Z', radio: '2026-12-23T10:00:00Z' }),
		).toBe('radio');
		expect(
			pickSidebarFeature({ digest: '2026-12-23T09:00:00Z', news: '2026-12-23T10:00:00Z' }),
		).toBe('news');
		expect(pickSidebarFeature({})).toBeUndefined();
	});

	it('prefers digest, then radio, on the same time', () => {
		const t = '2026-12-23T09:00:00Z';
		expect(pickSidebarFeature({ digest: t, radio: t, news: t })).toBe('digest');
		expect(pickSidebarFeature({ radio: t, news: t })).toBe('radio');
	});
});
