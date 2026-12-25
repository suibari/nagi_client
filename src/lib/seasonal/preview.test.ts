import { describe, expect, it } from 'vitest';
import { hatsunagiPreviewYear, isSeasonPreview, seasonPreviewRequested } from './preview';

describe('seasonPreviewRequested', () => {
	it('preview=1 のときだけ頼む', () => {
		expect(seasonPreviewRequested(new URL('https://nagi.test/hatsunagi?preview=1'))).toBe(true);
		expect(seasonPreviewRequested(new URL('https://nagi.test/hatsunagi'))).toBe(false);
		expect(seasonPreviewRequested(new URL('https://nagi.test/hatsunagi?preview=0'))).toBe(false);
		expect(seasonPreviewRequested(new URL('https://nagi.test/hatsunagi?preview=true'))).toBe(false);
	});
});

describe('isSeasonPreview', () => {
	it('応答の preview: true だけをプレビューとみなす', () => {
		expect(isSeasonPreview({ preview: true })).toBe(true);
		expect(isSeasonPreview({ preview: false })).toBe(false);
		expect(isSeasonPreview({})).toBe(false);
		expect(isSeasonPreview(undefined)).toBe(false);
	});
});

describe('hatsunagiPreviewYear', () => {
	it('JST の12月だけ翌年を返す', () => {
		expect(hatsunagiPreviewYear(Date.parse('2026-12-25T12:00:00+09:00'))).toBe(2027);
		expect(hatsunagiPreviewYear(Date.parse('2026-12-01T00:00:00+09:00'))).toBe(2027);
		expect(hatsunagiPreviewYear(Date.parse('2026-11-30T23:59:00+09:00'))).toBeUndefined();
		expect(hatsunagiPreviewYear(Date.parse('2027-01-01T00:00:00+09:00'))).toBeUndefined();
		// UTC ではまだ12月31日でも、JST で1月1日なら頼まない。
		expect(hatsunagiPreviewYear(Date.parse('2026-12-31T16:00:00Z'))).toBeUndefined();
	});
});
