import { describe, expect, it } from 'vitest';
import {
	formatPreviewGeneratedAt,
	hatsunagiPreviewYear,
	isSeasonPreview,
	seasonPreviewRefreshRequested,
	seasonPreviewRequested,
	withoutPreviewRefresh,
	wrappedPreviewGenerating,
} from './preview';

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

describe('ふりかえりの仮生成（作り直し・聞き直し・日時）', () => {
	it('refresh は preview=1 と一緒のときだけ', () => {
		expect(
			seasonPreviewRefreshRequested(
				new URL('https://nagi.test/diary?tab=wrapped&preview=1&refresh=1'),
			),
		).toBe(true);
		expect(
			seasonPreviewRefreshRequested(new URL('https://nagi.test/diary?tab=wrapped&refresh=1')),
		).toBe(false);
		expect(
			seasonPreviewRefreshRequested(
				new URL('https://nagi.test/diary?tab=wrapped&preview=1&refresh=0'),
			),
		).toBe(false);
	});

	it('refresh だけを URL から取り除く', () => {
		const url = withoutPreviewRefresh(
			new URL('https://nagi.test/diary?tab=wrapped&preview=1&refresh=1#top'),
		);
		expect(url.pathname).toBe('/diary');
		expect(url.search).toBe('?tab=wrapped&preview=1');
		expect(url.hash).toBe('#top');
	});

	it('書いているあいだだけ聞き直す。書けた・書けなかったら止める', () => {
		expect(
			wrappedPreviewGenerating({ preview: true, previewGeneration: { state: 'generating' } }),
		).toBe(true);
		expect(wrappedPreviewGenerating({ preview: true, previewGeneration: { state: 'ready' } })).toBe(
			false,
		);
		expect(
			wrappedPreviewGenerating({ preview: true, previewGeneration: { state: 'failed' } }),
		).toBe(false);
		expect(wrappedPreviewGenerating({ preview: true })).toBe(false);
		// プレビューでない応答では聞き直さない。
		expect(wrappedPreviewGenerating({ previewGeneration: { state: 'generating' } })).toBe(false);
		expect(wrappedPreviewGenerating(undefined)).toBe(false);
	});

	it('生成日時は日本時間で出す', () => {
		expect(formatPreviewGeneratedAt('2026-12-25T03:01:00.000Z', 'ja-JP')).toBe('2026/12/25 12:01');
		expect(formatPreviewGeneratedAt('2026-12-25T03:01:00.000Z', 'en-US')).toBe(
			'Dec 25, 2026, 12:01 PM',
		);
		expect(formatPreviewGeneratedAt(undefined, 'ja-JP')).toBe('');
		expect(formatPreviewGeneratedAt('not-a-date', 'ja-JP')).toBe('');
	});
});
