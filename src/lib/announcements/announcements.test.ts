import { describe, expect, it } from 'vitest';
import {
	listAnnouncements,
	showsAnnouncements,
	unreadAnnouncements,
	type Announcement,
} from './announcements';

const item = (id: string, over: Partial<Announcement> = {}): Announcement => ({
	id,
	importance: 'normal',
	publishedAt: '2026-12-10T00:00:00+09:00',
	expiresAt: '2026-12-20T00:00:00+09:00',
	title: { ja: id, en: id },
	body: { ja: id, en: id },
	links: [],
	...over,
});
const at = (value: string) => Date.parse(value);
const now = at('2026-12-15T00:00:00+09:00');
const member = { now, guest: false, closed: [] as string[] };

const pickAnnouncement = (...args: Parameters<typeof unreadAnnouncements>) =>
	unreadAnnouncements(...args).at(0);

describe('出すお知らせ（UI-19・UI-20）', () => {
	it('重要を先に、同じ重要度なら新しいものを選ぶ', () => {
		const items = [
			item('old'),
			item('new', { publishedAt: '2026-12-14T00:00:00+09:00' }),
			item('important', { importance: 'important', publishedAt: '2026-12-01T00:00:00+09:00' }),
		];
		expect(pickAnnouncement(items, member)?.id).toBe('important');
		expect(pickAnnouncement(items, { ...member, closed: ['important'] })?.id).toBe('new');
		expect(pickAnnouncement(items, { ...member, closed: ['important', 'new'] })?.id).toBe('old');
		expect(
			pickAnnouncement(items, { ...member, closed: ['important', 'new', 'old'] }),
		).toBeUndefined();
	});

	it('公開日時から期限の直前まで出す', () => {
		const items = [item('a')];
		const visible = (value: string) =>
			Boolean(pickAnnouncement(items, { ...member, now: at(value) }));
		expect(visible('2026-12-09T23:59:59+09:00')).toBe(false);
		expect(visible('2026-12-10T00:00:00+09:00')).toBe(true);
		expect(visible('2026-12-19T23:59:59+09:00')).toBe(true);
		expect(visible('2026-12-20T00:00:00+09:00')).toBe(false);
	});

	it('ゲストには重要なものだけを出す', () => {
		const items = [item('normal'), item('important', { importance: 'important' })];
		expect(pickAnnouncement(items, { ...member, guest: true })?.id).toBe('important');
		expect(pickAnnouncement([items[0]], { ...member, guest: true })).toBeUndefined();
	});

	it('過去分は期限切れを残し、公開前を除く（UI-21）', () => {
		const items = [
			item('expired', {
				publishedAt: '2026-11-01T00:00:00+09:00',
				expiresAt: '2026-11-10T00:00:00+09:00',
			}),
			item('future', { publishedAt: '2026-12-16T00:00:00+09:00' }),
			item('current', { importance: 'important' }),
		];
		expect(listAnnouncements(items, { now, guest: false }).map(({ id }) => id)).toEqual([
			'current',
			'expired',
		]);
		expect(listAnnouncements(items, { now, guest: true }).map(({ id }) => id)).toEqual(['current']);
	});

	it('サインインの途中では出さない', () => {
		expect(showsAnnouncements('/login')).toBe(false);
		expect(showsAnnouncements('/oauth/callback')).toBe(false);
		expect(showsAnnouncements('/feed')).toBe(true);
	});
});
