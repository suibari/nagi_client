import { describe, expect, it } from 'vitest';
import type { DiaryMoodView } from '$lib/api/types';
import {
	blueskyMoodRange,
	blueskyPostUrl,
	isBlueskyMood,
	moodsFromPage,
	summarizeMoodDays,
} from './mood';

const nagi = (date: string, valence: number): DiaryMoodView => ({
	uri: `at://did:plc:alice/com.suibari.nagi.post/${date}-${valence}`,
	date,
	createdAt: `${date}T03:00:00.000Z`,
	valence,
	text: 'nagi',
});
const bluesky = (date: string, valence: number): DiaryMoodView => ({
	uri: `at://did:plc:alice/app.bsky.feed.post/${date.replaceAll('-', '')}${valence + 5}`,
	date,
	createdAt: `${date}T04:00:00.000Z`,
	valence,
	text: '',
	source: 'bluesky',
});

describe('Bluesky 由来の気分（DIARY-10）', () => {
	it('source の無い点は Nagi の点として扱う', () => {
		expect(isBlueskyMood(nagi('2026-12-01', 2))).toBe(false);
		expect(isBlueskyMood(bluesky('2026-12-01', 2))).toBe(true);
	});

	it('その日の点がすべて Bluesky 由来のときだけ bluesky の日にする', () => {
		const days = summarizeMoodDays([
			bluesky('2026-11-01', 3),
			bluesky('2026-11-01', -1),
			bluesky('2026-11-02', 2),
			nagi('2026-11-02', 4),
			nagi('2026-11-03', 1),
		]);
		expect(days.get('2026-11-01')?.bluesky).toBe(true);
		expect(days.get('2026-11-02')?.bluesky).toBe(false);
		expect(days.get('2026-11-03')?.bluesky).toBe(false);
		// 集計（中央値・帯）は由来に関わらず同じ規則のまま。
		expect(days.get('2026-11-02')?.median).toBe(3);
	});

	it('注記の期間は表示する日の中の Bluesky 由来の点から作る', () => {
		const moods = [
			bluesky('2026-10-20', 1),
			bluesky('2026-11-03', 2),
			bluesky('2026-11-20', -2),
			nagi('2026-11-25', 3),
		];
		expect(blueskyMoodRange(moods)).toEqual({ from: '2026-10-20', to: '2026-11-20' });
		const november = Array.from(
			{ length: 30 },
			(_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`,
		);
		expect(blueskyMoodRange(moods, november)).toEqual({ from: '2026-11-03', to: '2026-11-20' });
		expect(blueskyMoodRange([nagi('2026-11-25', 3)])).toBeUndefined();
	});

	it('Bluesky の投稿 URI だけを bsky.app の URL にする', () => {
		expect(blueskyPostUrl('at://did:plc:alice/app.bsky.feed.post/3kabc')).toBe(
			'https://bsky.app/profile/did:plc:alice/post/3kabc',
		);
		expect(blueskyPostUrl('at://did:plc:alice/com.suibari.nagi.post/3kabc')).toBeUndefined();
		expect(blueskyPostUrl('https://example.com/app.bsky.feed.post/1')).toBeUndefined();
	});
});

describe('moodsFromPage（API-23）', () => {
	it('blueskyMoods を本文なし・由来付きで moods の後ろに混ぜる', () => {
		const merged = moodsFromPage({
			moods: [nagi('2026-11-02', 4)],
			blueskyMoods: [
				{
					uri: 'at://did:plc:alice/app.bsky.feed.post/3kx',
					date: '2026-11-01',
					createdAt: '2026-11-01T03:00:00.000Z',
					valence: -2,
					source: 'bluesky',
				},
			],
		});
		expect(merged).toHaveLength(2);
		expect(merged[1]).toEqual({
			uri: 'at://did:plc:alice/app.bsky.feed.post/3kx',
			date: '2026-11-01',
			createdAt: '2026-11-01T03:00:00.000Z',
			valence: -2,
			text: '',
			source: 'bluesky',
		});
	});

	it('blueskyMoods が無い（旧AppView・要求しない）ときは moods のまま', () => {
		const moods = [nagi('2026-11-02', 4)];
		expect(moodsFromPage({ moods })).toBe(moods);
		expect(moodsFromPage({})).toEqual([]);
	});
});
