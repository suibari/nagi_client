import { describe, expect, it } from 'vitest';
import type { CardBoardEntry } from '$lib/api/types';
import {
	KEEP_PER_CARD,
	ROTATION_KEEP,
	boardSummary,
	canDonateOne,
	donateFlightPlan,
	donateVibration,
	matchesBoardFilter,
} from './share-board';

describe('donateFlightPlan', () => {
	it('置いたカードを1枚ずつに展開し、合計の Ƶ を保つ', () => {
		const plan = donateFlightPlan([
			{ volume: 1, id: 1, rarity: 'N', quantity: 3, zenny: 3 },
			{ volume: 1, id: 13, rarity: 'R', quantity: 1, zenny: 3 },
		]);
		expect(plan.map((s) => s.id)).toEqual([1, 1, 1, 13]);
		expect(plan.reduce((sum, s) => sum + s.zenny, 0)).toBe(6);
	});

	it('だんだん加速し、間隔は下限で止まる', () => {
		const plan = donateFlightPlan([{ volume: 1, id: 1, rarity: 'N', quantity: 60, zenny: 60 }]);
		const gaps = plan.slice(1).map((s, i) => s.delayMs - plan[i].delayMs);
		expect(gaps[0]).toBeGreaterThan(gaps[5]);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(69);
		// 60枚でも10秒以内に流し終える。
		expect(plan.at(-1)!.delayMs).toBeLessThan(10_000);
	});

	it('何も置いていなければ空', () => {
		expect(donateFlightPlan([])).toEqual([]);
	});
});

describe('donateVibration', () => {
	it('レアほど強い', () => {
		const total = (r: Parameters<typeof donateVibration>[0]) =>
			donateVibration(r).reduce((a, b) => a + b, 0);
		expect(total('N')).toBeLessThan(total('R'));
		expect(total('R')).toBeLessThan(total('SR'));
		expect(total('UR')).toBeLessThan(total('AAR'));
	});
});

const entry = (over: Partial<CardBoardEntry> & { owned?: boolean } = {}): CardBoardEntry => {
	const { owned = false, ...rest } = over;
	return {
		card: {
			id: 1,
			volume: 1,
			rarity: 'N',
			attribute: 'wind',
			atk: 0,
			def: 0,
			nameJa: '',
			nameEn: '',
			raceJa: '',
			raceEn: '',
			textJa: '',
			textEn: '',
			owned,
		},
		available: false,
		price: 1,
		zenny: 1,
		donatable: 0,
		bulkDonatable: 0,
		canTake: false,
		wanted: false,
		wantedByOthers: false,
		...rest,
	};
};

describe('ルールの写し', () => {
	it('1枚ずつは1枚を残し、まとめてはローテーションの3枚を残す（CARD-07）', () => {
		expect(KEEP_PER_CARD).toBe(1);
		expect(ROTATION_KEEP).toBe(3);
	});
});

describe('boardSummary', () => {
	it('まとめて置く枚数と Ƶ は bulkDonatable から数える', () => {
		const summary = boardSummary([
			entry({ owned: true, donatable: 4, bulkDonatable: 2, zenny: 10 }),
			entry({ owned: true, donatable: 1, bulkDonatable: 0, zenny: 1 }),
		]);
		expect(summary.bulkCount).toBe(2);
		expect(summary.bulkZenny).toBe(20);
	});

	it('旧 AppView で bulkDonatable が無ければ1枚ずつの数を使う', () => {
		const old = entry({ owned: true, donatable: 3 });
		delete old.bulkDonatable;
		expect(boardSummary([old]).bulkCount).toBe(3);
	});

	it('ほしいカードがボードにあるときと、ほしい人がいるカードを置けるときだけ案内する', () => {
		expect(boardSummary([entry({ wanted: true, available: false })]).wantedInStock).toBe(false);
		expect(boardSummary([entry({ wanted: true, available: true })]).wantedInStock).toBe(true);
		expect(
			boardSummary([entry({ owned: true, wantedByOthers: true, donatable: 0 })]).wantedByOthers,
		).toBe(false);
		expect(
			boardSummary([entry({ owned: true, wantedByOthers: true, donatable: 1 })]).wantedByOthers,
		).toBe(true);
	});
});

describe('canDonateOne', () => {
	it('1枚ずつのボタンは、ほしい人がいて置ける手持ちにだけ出す', () => {
		expect(canDonateOne(entry({ owned: true, donatable: 1 }))).toBe(false);
		expect(canDonateOne(entry({ owned: true, donatable: 0, wantedByOthers: true }))).toBe(false);
		expect(canDonateOne(entry({ owned: true, donatable: 1, wantedByOthers: true }))).toBe(true);
	});
});

describe('matchesBoardFilter', () => {
	it('受け取れる・ほしいで絞り込む', () => {
		const takeable = entry({ available: true });
		const spare = entry({ owned: true, donatable: 1 });
		const wantedMine = entry({ wanted: true });
		const wantedOthers = entry({ owned: true, donatable: 1, wantedByOthers: true });
		const ownedInStock = entry({ owned: true, available: true });
		expect(matchesBoardFilter(takeable, 'take')).toBe(true);
		expect(matchesBoardFilter(ownedInStock, 'take')).toBe(false);
		expect(matchesBoardFilter(wantedMine, 'want')).toBe(true);
		expect(matchesBoardFilter(wantedOthers, 'want')).toBe(true);
		expect(matchesBoardFilter(spare, 'want')).toBe(false);
		expect(matchesBoardFilter(spare, 'all')).toBe(true);
	});
});
