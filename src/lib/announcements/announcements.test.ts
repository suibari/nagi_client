import { describe, expect, it } from 'vitest';
import {
	announcements,
	listAnnouncements,
	showsAnnouncements,
	unreadAnnouncements,
	type Announcement,
} from './announcements';
import { announcementBodyProblems, plainAnnouncementBody } from './body';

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

	it('過去分は期限切れを残し、取り下げと公開前を除く（UI-21）', () => {
		const items = [
			item('expired', {
				publishedAt: '2026-11-01T00:00:00+09:00',
				expiresAt: '2026-11-10T00:00:00+09:00',
			}),
			item('withdrawn', { importance: 'important', withdrawn: true }),
			item('future', { publishedAt: '2026-12-16T00:00:00+09:00' }),
			item('current', { importance: 'important' }),
		];
		expect(listAnnouncements(items, { now, guest: false }).map(({ id }) => id)).toEqual([
			'current',
			'expired',
		]);
		expect(listAnnouncements(items, { now, guest: true }).map(({ id }) => id)).toEqual(['current']);
		expect(pickAnnouncement([items[1]], member)).toBeUndefined();
	});

	it('サインインの途中では出さない', () => {
		expect(showsAnnouncements('/login')).toBe(false);
		expect(showsAnnouncements('/oauth/callback')).toBe(false);
		expect(showsAnnouncements('/feed')).toBe(true);
	});
});

describe('同梱のデータ（docs/announcements.md）', () => {
	it('id が重ならない', () => {
		const ids = announcements.map(({ id }) => id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it.each(announcements.map((entry) => [entry.id, entry] as const))('%s の形が正しい', (id, a) => {
		// AppView の ANNOUNCEMENT_ID と同じ形。外れると閉じた記録を保存できない。
		expect(id).toMatch(/^[a-z0-9][a-z0-9-]{0,63}$/);
		expect(['normal', 'important']).toContain(a.importance);
		expect(at(a.publishedAt)).toBeLessThan(at(a.expiresAt));
		for (const text of [a.title, a.body, ...a.links.map(({ label }) => label)]) {
			expect(text.ja.trim()).not.toBe('');
			expect(text.en.trim()).not.toBe('');
		}
		expect([...a.title.ja].length).toBeLessThanOrEqual(40);
		expect([...plainAnnouncementBody(a.body.ja)].length).toBeLessThanOrEqual(300);
		expect(announcementBodyProblems(a.body.ja)).toEqual([]);
		expect(announcementBodyProblems(a.body.en)).toEqual([]);
		for (const { href } of a.links) expect(href).toMatch(/^(?:\/(?!\/)|https:\/\/)/);
		if (a.subject) {
			expect(a.subject.uri).toMatch(
				new RegExp(`^at://did:(?:plc|web):[^/]+/com\\.suibari\\.nagi\\.announcement/${id}$`),
			);
			expect(a.subject.cid).toMatch(/^bafyrei[a-z2-7]+$/);
		}
	});
});
