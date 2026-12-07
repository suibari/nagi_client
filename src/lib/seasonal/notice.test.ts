import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { get, writable } from 'svelte/store';
vi.mock('$lib/api/appview', () => ({ getPreferences: vi.fn(), appviewPutPreferences: vi.fn() }));
vi.mock('$lib/oauth/session.svelte', () => ({ session: writable<object | null>(null) }));
import { appviewPutPreferences, getPreferences } from '$lib/api/appview';
import type { PreferencesView } from '$lib/api/types';
import { session } from '$lib/oauth/session.svelte';
import { markSeasonalSeen, startSeasonalNotice, wrappedUnread } from './notice.svelte';

const setSession = (value: object | null) =>
	(session as unknown as ReturnType<typeof writable<object | null>>).set(value);
let stop: (() => void) | undefined;

beforeEach(() => {
	vi.useFakeTimers();
	// 2026-12-27 JST：ふりかえりのタブの期間中。
	vi.setSystemTime(new Date('2026-12-27T03:00:00Z'));
	vi.mocked(getPreferences).mockReset();
	vi.mocked(appviewPutPreferences).mockReset();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.stubGlobal('document', {
		hidden: false,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	});
	setSession(null);
});
afterEach(() => {
	stop?.();
	stop = undefined;
	setSession(null);
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it('keeps the dot cleared for the same session when saving the read state fails', async () => {
	vi.mocked(getPreferences).mockResolvedValue({ wrappedReadyYear: 2026 } as PreferencesView);
	vi.mocked(appviewPutPreferences).mockRejectedValue(new Error('offline'));
	stop = startSeasonalNotice();
	setSession({ did: 'did:plc:alice' });
	await vi.advanceTimersByTimeAsync(0);
	expect(get(wrappedUnread)).toBe(1);

	await markSeasonalSeen('wrapped', 2026);
	expect(appviewPutPreferences).toHaveBeenCalledTimes(1);
	expect(get(wrappedUnread)).toBe(0);
});

it('does not carry a failed read state over to another session', async () => {
	vi.mocked(getPreferences).mockResolvedValue({ wrappedReadyYear: 2026 } as PreferencesView);
	let reject!: (cause: unknown) => void;
	vi.mocked(appviewPutPreferences).mockReturnValue(
		new Promise((_, fail) => (reject = fail)) as ReturnType<typeof appviewPutPreferences>,
	);
	stop = startSeasonalNotice();
	setSession({ did: 'did:plc:alice' });
	await vi.advanceTimersByTimeAsync(0);
	const saving = markSeasonalSeen('wrapped', 2026);
	expect(get(wrappedUnread)).toBe(0);

	setSession({ did: 'did:plc:alice' });
	reject(new Error('offline'));
	await saving;
	await vi.advanceTimersByTimeAsync(0);
	expect(get(wrappedUnread)).toBe(1);
});
