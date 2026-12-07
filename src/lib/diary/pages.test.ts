import { describe, expect, it } from 'vitest';
import { buildDiaryGraph, buildDiaryGraphForMonth } from './calendar';
import { adjacentDiaryDate, monthOutsideGraph } from './pages';

describe('adjacentDiaryDate', () => {
	const dates = ['2026-11-28', '2026-12-04', '2026-12-01'];

	it('日記のない日を飛ばして前後の日記を返す', () => {
		expect(adjacentDiaryDate(dates, '2026-12-04', -1)).toBe('2026-12-01');
		expect(adjacentDiaryDate(dates, '2026-12-01', -1)).toBe('2026-11-28');
		expect(adjacentDiaryDate(dates, '2026-11-28', 1)).toBe('2026-12-01');
	});

	it('日記のない日からも最も近い日記を返す', () => {
		expect(adjacentDiaryDate(dates, '2026-12-02', -1)).toBe('2026-12-01');
		expect(adjacentDiaryDate(dates, '2026-12-02', 1)).toBe('2026-12-04');
	});

	it('端では undefined', () => {
		expect(adjacentDiaryDate(dates, '2026-11-28', -1)).toBeUndefined();
		expect(adjacentDiaryDate(dates, '2026-12-04', 1)).toBeUndefined();
	});
});

describe('monthOutsideGraph', () => {
	const today = new Date(2026, 11, 4, 12);

	it('前方向は、今の範囲の左端の前日を含む範囲になる月を返す', () => {
		const graph = buildDiaryGraph(today);
		const month = monthOutsideGraph(graph, -1, today)!;
		const older = buildDiaryGraphForMonth(month, today);
		expect(older.from < graph.from).toBe(true);
		expect(older.to >= graph.from).toBe(true);
	});

	it('左端が月初ちょうどなら前の月へ移る', () => {
		const graph = { weeks: [], from: '2025-11-01', to: '2026-10-31' };
		expect(monthOutsideGraph(graph, -1, today)).toBe('2025-10');
	});

	it('後方向は今日を含む範囲より先へ出ない', () => {
		expect(monthOutsideGraph(buildDiaryGraph(today), 1, today)).toBeUndefined();
	});

	it('古い範囲からは、右端の翌日を含む範囲になる月を返す', () => {
		const old = buildDiaryGraphForMonth('2025-03', today);
		const month = monthOutsideGraph(old, 1, today)!;
		const newer = buildDiaryGraphForMonth(month, today);
		expect(newer.to > old.to).toBe(true);
		expect(newer.from <= old.to).toBe(true);
	});

	it('日記の空白が長くても、1年近く先まで一度に進む', () => {
		const old = buildDiaryGraphForMonth('2024-01', today);
		expect(monthOutsideGraph(old, 1, today)).toBe('2024-12');
		expect(monthOutsideGraph(buildDiaryGraphForMonth('2025-03', today), 1, today)).toBe('2025-11');
		for (const month of ['2023-02', '2024-06', '2025-09', '2025-11']) {
			const graph = buildDiaryGraphForMonth(month, today);
			const newer = buildDiaryGraphForMonth(monthOutsideGraph(graph, 1, today)!, today);
			expect(newer.from <= graph.to).toBe(true);
			expect(newer.to > graph.to).toBe(true);
		}
	});
});
