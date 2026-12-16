import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appviewPutPreferences, getPreferences } from '$lib/api/appview';
import type { OAuthSession } from '$lib/oauth/session.svelte';
import { getSharedPreferences } from './shared-read';
import { PREFERENCES_REUSE_MS } from './view-cache';

/** 取得の応答を、テストが好きな順に返せるようにする。 */
function account() {
	const waiting: ((marker: string) => void)[] = [];
	const fetchHandler = vi.fn(
		() =>
			new Promise<Response>((resolve) =>
				waiting.push((marker) => resolve(Response.json({ marker }))),
			),
	);
	return {
		current: { did: 'did:plc:alice', fetchHandler } as unknown as OAuthSession,
		fetchHandler,
		waiting,
	};
}

describe('起動時の設定の読み取り（PREF-09）', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('同時の読み取りと、直後の読み取りを1回にまとめる', async () => {
		const { current, fetchHandler, waiting } = account();
		const both = Promise.all([getSharedPreferences(current), getSharedPreferences(current)]);
		waiting[0]('a');
		await both;
		expect(await getSharedPreferences(current)).toEqual({ marker: 'a' });
		expect(fetchHandler).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(PREFERENCES_REUSE_MS);
		void getSharedPreferences(current);
		expect(fetchHandler).toHaveBeenCalledTimes(2);
	});

	it('失敗は残さず、次の読み取りで取り直す', async () => {
		const { current, fetchHandler } = account();
		fetchHandler.mockRejectedValueOnce(new TypeError('offline'));
		await expect(getSharedPreferences(current)).rejects.toThrow('offline');
		void getSharedPreferences(current);
		expect(fetchHandler).toHaveBeenCalledTimes(2);
	});

	it('別のセッションの応答を使わない', async () => {
		const alice = account();
		const bob = account();
		void getSharedPreferences(alice.current);
		void getSharedPreferences(bob.current);
		expect(bob.fetchHandler).toHaveBeenCalledTimes(1);
	});

	it('保存したら、その応答を使い、先に始めた取得の古い値を使わない', async () => {
		const { current, fetchHandler, waiting } = account();
		const old = getPreferences(current);
		const saved = appviewPutPreferences({}, current);
		waiting[1]('saved');
		await saved;
		waiting[0]('old');
		await old;
		expect(await getSharedPreferences(current)).toEqual({ marker: 'saved' });
		expect(fetchHandler).toHaveBeenCalledTimes(2);
	});
});
