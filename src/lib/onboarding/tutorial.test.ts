import { beforeEach, describe, expect, it, vi } from 'vitest';
import { feedTabs } from '$lib/feed-tabs/feed-tabs.svelte';
import { markZenkatsuPlayed } from '$lib/zenkatsu/notice';
import { dayNumber, firstWeekHintFor, TUTORIAL_TASKS, welcomeTutorial } from './tutorial.svelte';

const storage = new Map<string, string>();
beforeEach(() => {
	storage.clear();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
	});
	welcomeTutorial.load(undefined);
	feedTabs.hydrate();
});

describe('設定からの開き直し（PROFILE-03）', () => {
	it('記録の無い人は、記録を作らずに開ける', () => {
		welcomeTutorial.load('did:plc:old');
		expect(welcomeTutorial.open).toBe(false);
		welcomeTutorial.show();
		expect(welcomeTutorial.open).toBe(true);
		welcomeTutorial.close();
		for (const task of TUTORIAL_TASKS) welcomeTutorial.markDone(task);
		expect(welcomeTutorial.open).toBe(false);
		expect(welcomeTutorial.showEntry).toBe(false);
		expect(welcomeTutorial.hint).toBeUndefined();
		expect(storage.size).toBe(0);
	});

	it('入口を消した人が開いても、入口は消えたまま', () => {
		welcomeTutorial.start('did:plc:new');
		welcomeTutorial.dismiss();
		welcomeTutorial.show();
		expect(welcomeTutorial.open).toBe(true);
		expect(welcomeTutorial.showEntry).toBe(false);
	});
});

describe('項目（PROFILE-03）', () => {
	it('書かなくてよいものから並べ、感情グラフは含めない', () => {
		expect(TUTORIAL_TASKS).toEqual(['reaction', 'card', 'post']);
	});

	it('以前の3項目を終えて祝われた人には、入口を出し直さず、もう祝わない', () => {
		storage.set(
			'nagi-welcome-tutorial:did:plc:early',
			JSON.stringify({ done: ['post', 'reaction', 'mood'], celebrated: true }),
		);
		welcomeTutorial.load('did:plc:early');
		expect(welcomeTutorial.done).toEqual(['reaction', 'post']);
		expect(welcomeTutorial.showEntry).toBe(false);
		welcomeTutorial.markDone('card');
		expect(welcomeTutorial.complete).toBe(true);
		expect(welcomeTutorial.celebrating).toBe(false);
	});

	it('3つ目が済んだ瞬間に開いて祝う', () => {
		welcomeTutorial.start('did:plc:new');
		welcomeTutorial.close();
		welcomeTutorial.markDone('reaction');
		welcomeTutorial.markDone('card');
		expect(welcomeTutorial.open).toBe(false);
		welcomeTutorial.markDone('post');
		expect(welcomeTutorial.open).toBe(true);
		expect(welcomeTutorial.celebrating).toBe(true);
	});
});

describe('初週の案内（PROFILE-21）', () => {
	const start = '2026-12-01';
	const on = (day: number) => `2026-12-${String(day).padStart(2, '0')}`;
	const posted = { done: ['post' as const], startedOn: start };

	it('登録日を1日目として数える。月をまたいでも数える', () => {
		expect(dayNumber(start, start)).toBe(1);
		expect(dayNumber('2026-11-29', '2026-12-02')).toBe(4);
		expect(dayNumber('bad', start)).toBeUndefined();
	});

	const noTab = { hasBskyTab: false };

	it('書いた人には2〜3日目に3行日記、4〜5日目に感情グラフ、6〜7日目にタブカスタム、8〜9日目にゼンカツ。1日目と10日目からは出さない', () => {
		const hints = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((day) =>
			firstWeekHintFor(posted, on(day), noTab),
		);
		expect(hints).toEqual([
			undefined,
			'trilines',
			'trilines',
			'mood',
			'mood',
			'tabs',
			'tabs',
			'zenkatsu',
			'zenkatsu',
			undefined,
			undefined,
		]);
	});

	it('タブカスタムは、Blueskyのタブを持っている人と、タブ構成がまだ分からないうちは出さない', () => {
		expect(firstWeekHintFor(posted, on(6), { hasBskyTab: true })).toBeUndefined();
		expect(firstWeekHintFor(posted, on(7))).toBeUndefined();
		expect(firstWeekHintFor(posted, on(7), noTab)).toBe('tabs');
	});

	it('使わなかった案内や閉じた案内を、後ろの日へ繰り越さない', () => {
		// 3行日記を使わなかった人も、4日目は感情グラフ、6日目はタブ、8日目はゼンカツになる。
		expect(firstWeekHintFor({ ...posted, closedOn: on(3) }, on(4))).toBe('mood');
		expect(firstWeekHintFor({ ...posted, closedOn: on(5) }, on(6), noTab)).toBe('tabs');
		expect(firstWeekHintFor({ ...posted, closedOn: on(7) }, on(8), noTab)).toBe('zenkatsu');
		expect(firstWeekHintFor({ ...posted, closedOn: on(9) }, on(10), noTab)).toBeUndefined();
	});

	it('まだ書いていない人には出さない', () => {
		const saved = { done: ['reaction' as const, 'card' as const], startedOn: start };
		for (const day of [2, 3, 4, 5]) expect(firstWeekHintFor(saved, on(day), noTab)).toBeUndefined();
	});

	it('タブカスタムとゼンカツは、まだ書いていない人にも出す', () => {
		const saved = { done: [], startedOn: start };
		expect(firstWeekHintFor(saved, on(6), noTab)).toBe('tabs');
		expect(firstWeekHintFor(saved, on(7), noTab)).toBe('tabs');
		expect(firstWeekHintFor(saved, on(8), noTab)).toBe('zenkatsu');
		expect(firstWeekHintFor(saved, on(9), noTab)).toBe('zenkatsu');
	});

	it('登録日の無い記録（以前から使っている人）と、もう表示しないを選んだ人には出さない', () => {
		for (const day of [2, 4, 6, 8]) {
			expect(firstWeekHintFor({ done: ['post'] }, on(day), noTab)).toBeUndefined();
			expect(firstWeekHintFor({ ...posted, dismissed: true }, on(day), noTab)).toBeUndefined();
			expect(firstWeekHintFor(null, on(day), noTab)).toBeUndefined();
		}
	});

	it('閉じた日は出さず、翌日はまた出す。使った案内は翌日も出さない', () => {
		expect(firstWeekHintFor({ ...posted, closedOn: on(2) }, on(2))).toBeUndefined();
		expect(firstWeekHintFor({ ...posted, closedOn: on(2) }, on(3))).toBe('trilines');
		expect(firstWeekHintFor({ ...posted, used: ['trilines'] }, on(3))).toBeUndefined();
		expect(firstWeekHintFor({ ...posted, closedOn: on(4) }, on(5))).toBe('mood');
		expect(firstWeekHintFor({ ...posted, used: ['mood'] }, on(5))).toBeUndefined();
		expect(firstWeekHintFor({ ...posted, closedOn: on(6) }, on(6), noTab)).toBeUndefined();
		expect(firstWeekHintFor({ ...posted, closedOn: on(6) }, on(7), noTab)).toBe('tabs');
		expect(firstWeekHintFor({ ...posted, used: ['tabs'] }, on(7), noTab)).toBeUndefined();
		expect(firstWeekHintFor({ ...posted, closedOn: on(8) }, on(9))).toBe('zenkatsu');
		expect(firstWeekHintFor({ ...posted, used: ['zenkatsu'] }, on(9))).toBeUndefined();
	});

	it('以前のホーム画面への追加の使用記録は捨てて読む', () => {
		storage.set(
			'nagi-welcome-tutorial:did:plc:installed',
			JSON.stringify({ done: ['post'], startedOn: start, used: ['install', 'trilines'] }),
		);
		welcomeTutorial.load('did:plc:installed');
		expect(welcomeTutorial.saved?.used).toEqual(['trilines']);
	});

	it('タブ構成が分かってから、持っているタブでタブカスタムの案内を決める', () => {
		welcomeTutorial.start('did:plc:tabs', start);
		welcomeTutorial.today = on(6);
		expect(welcomeTutorial.hint).toBeUndefined();
		welcomeTutorial.tabsKnown = true;
		expect(welcomeTutorial.hint).toBe('tabs');
		feedTabs.tabs = [...feedTabs.tabs, { id: 'bsky-1', kind: 'bsky', source: 'following' }];
		expect(welcomeTutorial.hint).toBeUndefined();
		welcomeTutorial.load('did:plc:other');
		expect(welcomeTutorial.tabsKnown).toBe(false);
	});

	it('始めた日を記録に残し、閉じた日と使った案内を保存する', () => {
		welcomeTutorial.start('did:plc:new', start);
		welcomeTutorial.markDone('post');
		welcomeTutorial.today = on(2);
		expect(welcomeTutorial.hint).toBe('trilines');
		welcomeTutorial.closeHintToday();
		expect(welcomeTutorial.hint).toBeUndefined();
		welcomeTutorial.today = on(3);
		expect(welcomeTutorial.hint).toBe('trilines');
		welcomeTutorial.markHintUsed('trilines');
		expect(welcomeTutorial.hint).toBeUndefined();
		const saved = JSON.parse(storage.get('nagi-welcome-tutorial:did:plc:new') ?? '{}');
		expect(saved).toMatchObject({ startedOn: start, closedOn: on(2), used: ['trilines'] });
	});

	it('この端末でゼンカツを遊んだ人には、ゼンカツの案内を出さない', () => {
		welcomeTutorial.start('did:plc:player', start);
		welcomeTutorial.today = on(8);
		expect(welcomeTutorial.hint).toBe('zenkatsu');
		markZenkatsuPlayed('2026-12-02');
		expect(welcomeTutorial.hint).toBeUndefined();
	});
});
