import { describe, expect, it } from 'vitest';
import type { AdventCardView } from '$lib/api/types';
import {
	ADVENT_ORNAMENT_SOCKETS,
	adventPresentCard,
	adventPresentShareUrl,
	hideAdventOrnamentActors,
	hideSelectedAdventOrnaments,
	parseAdventPresentToken,
	adventDayFromReasonUri,
	adventOpenedDay,
	adventShareUrl,
	adventSlots,
	adventPreludeLights,
	ADVENT_STAR,
	adventYear,
	garlandPath,
	hideMutedAdventCards,
	isAdventMenuSeason,
	parseAdventDayParam,
	treeHalfWidth,
	unopenedOwnDays,
} from './advent';

describe('advent calendar dates', () => {
	it('opens each day at JST midnight', () => {
		expect(adventOpenedDay(2026, Date.parse('2026-11-30T14:59:59Z'))).toBe(0);
		expect(adventOpenedDay(2026, Date.parse('2026-11-30T15:00:00Z'))).toBe(1);
		expect(adventOpenedDay(2026, Date.parse('2026-12-24T15:00:00Z'))).toBe(25);
	});

	it('shows the menu from December 1 to January 7 (JST)', () => {
		expect(isAdventMenuSeason(Date.parse('2026-11-30T14:59:59Z'))).toBe(false);
		expect(isAdventMenuSeason(Date.parse('2026-11-30T15:00:00Z'))).toBe(true);
		expect(isAdventMenuSeason(Date.parse('2027-01-07T14:59:59Z'))).toBe(true);
		expect(isAdventMenuSeason(Date.parse('2027-01-07T15:00:00Z'))).toBe(false);
	});

	it('keeps pointing at last year’s calendar during January', () => {
		expect(adventYear(Date.parse('2027-01-05T00:00:00Z'))).toBe(2026);
		expect(adventYear(Date.parse('2026-12-05T00:00:00Z'))).toBe(2026);
	});

	it('parses only valid day params and notification URIs', () => {
		expect(parseAdventDayParam('3')).toBe(3);
		expect(parseAdventDayParam('24')).toBe(24);
		// 25日はカードが無い（SEASON-01）。
		expect(parseAdventDayParam('25')).toBeUndefined();
		expect(parseAdventDayParam('0')).toBeUndefined();
		expect(parseAdventDayParam('3a')).toBeUndefined();
		expect(adventDayFromReasonUri('at://did:plc:a/advent/2026-12-03')).toBe(3);
		expect(adventDayFromReasonUri('at://did:plc:a/chronicle/2026-12-03')).toBeUndefined();
	});
});

describe('share link', () => {
	it('adds lang=en only for English viewers', () => {
		expect(adventShareUrl('https://nagi.suibari.com', 3)).toBe(
			'https://nagi.suibari.com/advent?day=3',
		);
		expect(adventShareUrl('https://nagi.suibari.com', 3, 'en')).toBe(
			'https://nagi.suibari.com/advent?day=3&lang=en',
		);
	});
});

describe('tree layout', () => {
	const slots = adventSlots();

	it('places 24 ornaments from the bottom up and leaves the star empty', () => {
		expect(slots.map((slot) => slot.day)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
		const ys = slots.map((slot) => slot.y);
		for (let i = 1; i < ys.length; i += 1) expect(ys[i]).toBeLessThanOrEqual(ys[i - 1]);
		expect(slots[0].y).toBe(Math.max(...ys));
		// SEASON-22: 星の位置には飾りを置かない。
		for (const slot of slots) expect(slot.y).toBeGreaterThan(ADVENT_STAR.y + 8);
	});

	it('keeps every ornament on the tree', () => {
		for (const slot of slots)
			expect(Math.abs(slot.x - 50)).toBeLessThanOrEqual(treeHalfWidth(slot.y));
	});

	it('draws the garland through days 1–24 in order', () => {
		const path = garlandPath(slots);
		expect(path.startsWith(`M ${slots[0].x} ${slots[0].y}`)).toBe(true);
		expect(path.split(/[MQ]/).filter((part) => part.trim()).length).toBe(24);
	});
});

describe('letter animation', () => {
	const card = (day: number, did: string) => ({ day, actor: { did } }) as AdventCardView;

	it('lists only the viewer’s unopened cards, oldest first', () => {
		const cards = [card(5, 'did:me'), card(2, 'did:me'), card(3, 'did:other'), card(1, 'did:me')];
		expect(unopenedOwnDays(cards, 'did:me', [1])).toEqual([2, 5]);
		expect(unopenedOwnDays(cards, undefined, [])).toEqual([]);
	});
});

describe('hideMutedAdventCards', () => {
	const card = (day: number, did: string) =>
		({
			year: 2026,
			day,
			actor: { did, handle: `${did}.test` },
			titleJa: '',
			titleEn: '',
			commentJa: '',
			commentEn: '',
			publishedAt: '',
		}) as AdventCardView;

	it('AppViewの伏せた日と、手元のミュートで伏せる日を合わせる', () => {
		const result = hideMutedAdventCards(
			{ cards: [card(1, 'a'), card(3, 'muted')], mutedDays: [2] },
			(did) => did === 'muted',
		);
		expect(result.cards.map((c) => c.day)).toEqual([1]);
		expect(result.mutedDays).toEqual([2, 3]);
	});

	it('ミュートが無ければそのまま返す', () => {
		const result = hideMutedAdventCards({ cards: [card(1, 'a')] }, () => false);
		expect(result.cards.map((c) => c.day)).toEqual([1]);
		expect(result.mutedDays).toEqual([]);
		expect(result.unavailableDays).toEqual([]);
	});

	it('表示できない日はミュートと分けて返し、重なる日はミュートにする（SEASON-15）', () => {
		const result = hideMutedAdventCards(
			{ cards: [card(1, 'a')], mutedDays: [2], unavailableDays: [4, 2, 3] },
			() => false,
		);
		expect(result.mutedDays).toEqual([2]);
		expect(result.unavailableDays).toEqual([3, 4]);
	});
});

describe('everyone ornaments (SEASON-18・19)', () => {
	const ornament = (i: number, did?: string) => ({
		x: 500,
		y: 100 + i,
		...(did ? { actor: { did, handle: `${did.slice(8)}.test` } } : {}),
	});

	it('keeps the sockets below the star and clear of the day ornaments, their badges and each other', () => {
		expect(ADVENT_ORNAMENT_SOCKETS).toHaveLength(37);
		// 縦の % は横の 1.25 倍の長さ。飾りの丸は日ごと・みんなとも幅の 5%（半径 2.5）。
		const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
			Math.hypot(a.x - b.x, (a.y - b.y) * 1.25);
		const sockets = ADVENT_ORNAMENT_SOCKETS.map((p) => ({ x: p.x / 10, y: p.y / 10 }));
		for (const p of sockets) {
			// SEASON-22: 星（高さの 2〜18%）より下で終わらせる。
			expect(p.y).toBeGreaterThanOrEqual(22);
			for (const slot of adventSlots()) {
				expect(dist(p, slot)).toBeGreaterThanOrEqual(2.5 + 2.5 + 1);
				// 右下の番号札にも重ねない。
				expect(dist(p, { x: slot.x + 2.2, y: slot.y + 1.9 })).toBeGreaterThanOrEqual(2 + 2.5 + 0.6);
			}
		}
		for (const a of sockets)
			for (const b of sockets) if (a !== b) expect(dist(a, b)).toBeGreaterThanOrEqual(10);
	});

	it('lights more sockets each day before the 25th, all of them on the 24th', () => {
		// SEASON-18: 25日にアバターに変わる位置に、日ごとに増える光の点。
		expect(adventPreludeLights(0)).toEqual([]);
		const keys = (day: number) => adventPreludeLights(day).map((p) => `${p.x}:${p.y}`);
		for (let day = 1; day < 24; day += 1) {
			expect(keys(day).length).toBeLessThanOrEqual(keys(day + 1).length);
			// 前の日の点は消えず、そのまま残る。
			expect(keys(day + 1).slice(0, keys(day).length)).toEqual(keys(day));
		}
		expect(keys(1).length).toBeGreaterThan(0);
		expect(new Set(keys(24))).toEqual(new Set(ADVENT_ORNAMENT_SOCKETS.map((p) => `${p.x}:${p.y}`)));
		// 25日以降は光の点ではなく、みんなの飾りを描く。
		expect(adventPreludeLights(25)).toEqual([]);
		// 序盤の点は木の上下に散らばる。
		const ys = adventPreludeLights(5).map((p) => p.y);
		expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(300);
	});

	it('drops the unnumbered ornaments of people chosen for a card, keeping positions', () => {
		const cards = [
			{ day: 3, actor: { did: 'did:plc:chosen' } },
			{ day: 9, actor: { did: 'did:plc:viewer' } },
		] as AdventCardView[];
		const list = [
			ornament(1, 'did:plc:a'),
			ornament(2, 'did:plc:chosen'),
			ornament(3),
			ornament(4, 'did:plc:viewer'),
			ornament(5, 'did:plc:b'),
		];
		const kept = hideSelectedAdventOrnaments(list, cards);
		expect(kept.map((o) => o.actor?.did)).toEqual(['did:plc:a', undefined, 'did:plc:b']);
		// 位置は付け替えない。
		expect(kept.map((o) => o.y)).toEqual([list[0].y, list[2].y, list[4].y]);
		// ミュートした相手の飾りは人が外れるので、照合できずに残る。
		const hidden = hideAdventOrnamentActors(list, 'did:plc:v', () => true);
		expect(hideSelectedAdventOrnaments(hidden, cards)).toHaveLength(5);
		// ゲストにも人が付くので、選ばれた人の飾りは同じように外れる。
		const guest = hideAdventOrnamentActors(list, undefined, () => true);
		expect(hideSelectedAdventOrnaments(guest, cards)).toHaveLength(3);
	});

	it('keeps the present only on ornaments that keep their person', () => {
		const present = { message: { titleJa: 't', titleEn: 't', commentJa: 'c', commentEn: 'c' } };
		const list = [
			{ ...ornament(1, 'did:plc:a'), present },
			{ ...ornament(2, 'did:plc:muted'), present },
			{ ...ornament(3, 'did:plc:b') },
		];
		const muted = (did: string) => did === 'did:plc:muted';
		expect(hideAdventOrnamentActors(list, 'did:plc:v', muted).map((o) => o.present)).toEqual([
			present,
			undefined,
			undefined,
		]);
		// ゲストはミュート一覧を持たないので、応答のまま人とプレゼントを見せる。
		expect(hideAdventOrnamentActors(list, undefined, muted).map((o) => o.present)).toEqual([
			present,
			present,
			undefined,
		]);
	});

	it('drops people from muted ornaments only, and keeps them for guests', () => {
		const list = [ornament(1, 'did:plc:a'), ornament(2, 'did:plc:muted'), ornament(3)];
		const muted = (did: string) => did === 'did:plc:muted';
		expect(hideAdventOrnamentActors(list, 'did:plc:v', muted).map((o) => o.actor?.did)).toEqual([
			'did:plc:a',
			undefined,
			undefined,
		]);
		expect(hideAdventOrnamentActors(list, undefined, muted).map((o) => o.actor?.did)).toEqual([
			'did:plc:a',
			'did:plc:muted',
			undefined,
		]);
	});
});

describe('present card (SEASON-20・21)', () => {
	it('looks like the December 25 card with the fixed text', () => {
		const card = adventPresentCard({ did: 'did:plc:a', handle: 'a.test' }, 2026);
		expect(card.day).toBe(25);
		expect(card.postUri).toBeUndefined();
		expect(card.titleJa).toBe('12月のNagiで、いっしょに過ごせたこと');
		expect(card.publishedAt).toBe('2026-12-24T15:00:00.000Z');
		// 投稿・リアクションの内容や件数に触れない定型文。
		expect(`${card.titleJa}${card.commentJa}`).not.toMatch(
			/ポスト|投稿|リアクション|こっそり|\d+(件|回|個)/,
		);
	});

	it("uses Bot-tan's message when the AppView wrote one", () => {
		const message = {
			titleJa: '焼きたてのメロンパン',
			titleEn: 'Fresh melon bread',
			commentJa: 'メロンパン、おいしそうだね！ありがとう、メリークリスマス！',
			commentEn: 'Your melon bread looks great! Thank you, and Merry Christmas!',
		};
		const card = adventPresentCard({ did: 'did:plc:a', handle: 'a.test' }, 2026, message);
		expect(card).toMatchObject({ day: 25, ...message });
		// 欠けた文面は使わず、定型文にする。
		const partial = adventPresentCard({ did: 'did:plc:a', handle: 'a.test' }, 2026, {
			...message,
			commentJa: '',
		});
		expect(partial.titleJa).toBe('12月のNagiで、いっしょに過ごせたこと');
		expect(partial.commentEn).toMatch(/^Having you here on Nagi/);
	});

	it('links with an opaque token only', () => {
		expect(adventPresentShareUrl('https://nagi.test', 'AbC-123_xyzAbC-123_xy')).toBe(
			'https://nagi.test/advent?present=AbC-123_xyzAbC-123_xy',
		);
		expect(adventPresentShareUrl('https://nagi.test', 'AbC-123_xyzAbC-123_xy', 'en')).toBe(
			'https://nagi.test/advent?present=AbC-123_xyzAbC-123_xy&lang=en',
		);
		expect(parseAdventPresentToken('AbC-123_xyzAbC-123_xy')).toBe('AbC-123_xyzAbC-123_xy');
		expect(parseAdventPresentToken('did:plc:abc')).toBeUndefined();
		expect(parseAdventPresentToken('short')).toBeUndefined();
		expect(parseAdventPresentToken(null)).toBeUndefined();
	});
});
