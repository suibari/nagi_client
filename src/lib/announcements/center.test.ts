import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '$lib/oauth/session.svelte';

const getSharedPreferences = vi.hoisted(() => vi.fn());
const appviewPutPreferences = vi.hoisted(() => vi.fn());
vi.mock('svelte/reactivity', () => ({ MediaQuery: class {} }));
vi.mock('$lib/preferences/shared-read', () => ({ getSharedPreferences }));
vi.mock('$lib/api/appview', () => ({ appviewPutPreferences }));
vi.mock('./announcements.json', () => {
	const entry = (id: string, importance: string) => ({
		id,
		importance,
		publishedAt: '2020-01-01T00:00:00Z',
		expiresAt: '2999-01-01T00:00:00Z',
		title: { ja: id, en: id },
		body: { ja: id, en: id },
		links: [],
	});
	return { default: { announcements: [entry('i', 'important'), entry('n', 'normal')] } };
});

const viewer = (did: string) => ({ did }) as OAuthSession;
const load = async () => {
	vi.resetModules();
	return (await import('./center.svelte')).announcementCenter;
};

beforeEach(() => {
	const items = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => items.set(key, value),
		removeItem: (key: string) => items.delete(key),
	});
	getSharedPreferences.mockReset().mockResolvedValue({ announcementsClosed: [] });
	appviewPutPreferences.mockReset().mockResolvedValue({});
});

describe('閉じた記録（UI-20）', () => {
	it('保存済みの記録を読み終えるまで出さない', async () => {
		let resolve!: (view: unknown) => void;
		getSharedPreferences.mockReturnValue(new Promise((r) => (resolve = r)));
		const center = await load();
		const opening = center.open(viewer('did:a'));
		expect(center.current).toBeUndefined();
		expect(center.isUnread('n')).toBe(false);
		resolve({ announcementsClosed: ['i'] });
		await opening;
		expect(center.current?.id).toBe('n');
	});

	it('閉じると保存し、開き直しても出さない', async () => {
		let center = await load();
		await center.open(viewer('did:a'));
		expect(center.isUnread('n')).toBe(true);
		center.close('i');
		expect(center.isUnread('i')).toBe(false);
		expect(center.current?.id).toBe('n');
		expect(appviewPutPreferences).toHaveBeenCalledWith(
			{ announcementsClosed: ['i'] },
			viewer('did:a'),
		);
		center = await load();
		getSharedPreferences.mockRejectedValue(new Error('offline'));
		await center.open(viewer('did:a'));
		expect(center.current?.id).toBe('n');
		// 別のアカウントには持ち越さない。
		await center.open(viewer('did:b'));
		expect(center.current?.id).toBe('i');
	});

	it('保存に失敗した分は、次に開いたときに送り直す', async () => {
		let center = await load();
		await center.open(viewer('did:a'));
		appviewPutPreferences.mockRejectedValueOnce(new Error('offline'));
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		center.close('i');
		center = await load();
		appviewPutPreferences.mockClear();
		await center.open(viewer('did:a'));
		expect(appviewPutPreferences).toHaveBeenCalledWith(
			{ announcementsClosed: ['i'] },
			viewer('did:a'),
		);
	});

	it('項目を返さない旧 AppView では、端末の記録だけで動く', async () => {
		getSharedPreferences.mockResolvedValue({});
		let center = await load();
		await center.open(viewer('did:a'));
		center.close('i');
		center = await load();
		appviewPutPreferences.mockClear();
		await center.open(viewer('did:a'));
		expect(center.current?.id).toBe('n');
		expect(appviewPutPreferences).not.toHaveBeenCalled();
	});

	it('ゲストには重要なものだけを出し、閉じたものはログイン後も出さない', async () => {
		const center = await load();
		await center.open(null);
		expect(center.current?.id).toBe('i');
		expect(center.past.map(({ id }) => id)).toEqual(['i']);
		center.close('i');
		expect(center.current).toBeUndefined();
		expect(appviewPutPreferences).not.toHaveBeenCalled();
		await center.open(viewer('did:a'));
		expect(center.current?.id).toBe('n');
		expect(appviewPutPreferences).toHaveBeenCalledWith(
			{ announcementsClosed: ['i'] },
			viewer('did:a'),
		);
	});
});
