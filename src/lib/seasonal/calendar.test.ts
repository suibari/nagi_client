import { describe, expect, it } from 'vitest';
import { isHatsunagiMenuSeason, isWrappedTabSeason, omikujiYear, wrappedYear } from './calendar';

const jst = (iso: string) => Date.parse(`${iso}+09:00`);

describe('季節イベントの暦', () => {
	it('ふりかえりのタブは 12/26 0:00 から 1/31 いっぱい（SEASON-06）', () => {
		expect(isWrappedTabSeason(jst('2026-12-25T23:59:59'))).toBe(false);
		expect(isWrappedTabSeason(jst('2026-12-26T00:00:00'))).toBe(true);
		expect(isWrappedTabSeason(jst('2027-01-31T23:59:59'))).toBe(true);
		expect(isWrappedTabSeason(jst('2027-02-01T00:00:00'))).toBe(false);
		expect(wrappedYear(jst('2027-01-20T12:00:00'))).toBe(2026);
	});

	it('初凪のメニューは 1/1 から 1/15 いっぱい（SEASON-08）', () => {
		expect(isHatsunagiMenuSeason(jst('2026-12-31T23:59:59'))).toBe(false);
		expect(isHatsunagiMenuSeason(jst('2027-01-01T00:00:00'))).toBe(true);
		expect(isHatsunagiMenuSeason(jst('2027-01-15T23:59:59'))).toBe(true);
		expect(isHatsunagiMenuSeason(jst('2027-01-16T00:00:00'))).toBe(false);
		expect(omikujiYear(jst('2027-01-01T00:00:00'))).toBe(2027);
	});
});
