import { get, writable } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAdventCalendar, getPreferences, putPreferences } from '$lib/api/appview';
import type { AdventReadState, PreferencesView } from '$lib/api/types';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { adventReadState, adventUnread, markAdventSeen, startAdventNotice } from './notice.svelte';

vi.mock('$lib/api/appview', () => ({
	getAdventCalendar: vi.fn(),
	getPreferences: vi.fn(),
	putPreferences: vi.fn(),
}));
vi.mock('$lib/oauth/session.svelte', () => ({ session: writable<OAuthSession | null>(null) }));

const year = 2026;
const day = 1;
const received: AdventReadState = { year, lastSeenDay: day, openedDays: [day] };
const emptyPreferences: PreferencesView = { readPositions: [], emojiFavorites: [], feedTabs: [] };
const receivedPreferences: PreferencesView = { ...emptyPreferences, adventRead: received };

function signIn(did = 'did:plc:synthetic-advent') {
	session.set({ did } as OAuthSession);
}

describe('アドカレのセッション別の既読状態', () => {
	let stop: () => void;

	beforeEach(() => {
		vi.resetAllMocks();
		vi.setSystemTime(new Date('2026-12-01T12:00:00+09:00'));
		vi.stubGlobal('document', new EventTarget());
		vi.mocked(getAdventCalendar).mockResolvedValue({ year, openedDay: day, cards: [] });
		stop = startAdventNotice();
	});

	afterEach(() => {
		stop();
		session.set(null);
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it('同じDIDの新しいセッションは自身の正常応答から未読を判定する', async () => {
		const previous = Promise.withResolvers<PreferencesView>();
		const current = Promise.withResolvers<PreferencesView>();
		vi.mocked(getPreferences)
			.mockReturnValueOnce(previous.promise)
			.mockReturnValueOnce(current.promise);

		signIn();
		await vi.waitFor(() => expect(getPreferences).toHaveBeenCalledTimes(1));
		signIn();
		await vi.waitFor(() => expect(getPreferences).toHaveBeenCalledTimes(2));

		previous.resolve(receivedPreferences);
		await previous.promise;
		expect(get(adventReadState)).toBeUndefined();
		expect(get(adventUnread)).toBe(0);

		current.resolve(emptyPreferences);
		await current.promise;
		expect(get(adventUnread)).toBe(1);
	});

	it('新しいセッションで取得が不成立なら以前の既読状態を使わない', async () => {
		vi.mocked(getPreferences)
			.mockResolvedValueOnce(receivedPreferences)
			.mockRejectedValueOnce(new Error('synthetic preference request failure'));

		signIn();
		await vi.waitFor(() => expect(get(adventReadState)).toEqual(received));
		signIn('did:plc:synthetic-other');
		await vi.waitFor(() => expect(getPreferences).toHaveBeenCalledTimes(2));

		expect(get(adventReadState)).toBeUndefined();
		expect(get(adventUnread)).toBe(0);
	});

	it('ログアウト前の保存応答を現在のセッションへ適用しない', async () => {
		const saved = Promise.withResolvers<PreferencesView>();
		vi.mocked(getPreferences).mockResolvedValue(emptyPreferences);
		vi.mocked(putPreferences).mockReturnValueOnce(saved.promise);

		signIn();
		await vi.waitFor(() => expect(get(adventUnread)).toBe(1));
		markAdventSeen(year, day);
		expect(get(adventUnread)).toBe(0);
		session.set(null);
		signIn();
		await vi.waitFor(() => expect(get(adventUnread)).toBe(1));

		saved.resolve(receivedPreferences);
		await saved.promise;
		expect(get(adventReadState)).toBeUndefined();
		expect(get(adventUnread)).toBe(1);
	});
});
