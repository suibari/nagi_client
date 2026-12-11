import { describe, expect, it } from 'vitest';
import { isNewsDay, newsDayKey, newsDayPath, shiftNewsDay, todayNewsDay } from './day';

describe('news day (JST calendar day)', () => {
	it('cuts days at JST midnight regardless of the viewer timezone', () => {
		expect(newsDayKey('2026-12-08T14:59:59Z')).toBe('2026-12-08');
		expect(newsDayKey('2026-12-08T15:00:00Z')).toBe('2026-12-09');
		expect(todayNewsDay(new Date('2026-12-08T15:30:00Z'))).toBe('2026-12-09');
	});
	it('validates real calendar days only', () => {
		expect(isNewsDay('2026-12-09')).toBe(true);
		expect(isNewsDay('2026-02-30')).toBe(false);
		expect(isNewsDay('2026-1-9')).toBe(false);
		expect(isNewsDay('recommended')).toBe(false);
	});
	it('shifts across months and years', () => {
		expect(shiftNewsDay('2026-01-01', -1)).toBe('2025-12-31');
		expect(shiftNewsDay('2026-02-28', 1)).toBe('2026-03-01');
	});
	it('keeps the category in the day page path', () => {
		expect(newsDayPath('2026-12-05')).toBe('/news/day/2026-12-05');
		expect(newsDayPath('2026-12-05', 'all')).toBe('/news/day/2026-12-05');
		expect(newsDayPath('2026-12-05', 'animals')).toBe('/news/day/2026-12-05?category=animals');
	});
});
