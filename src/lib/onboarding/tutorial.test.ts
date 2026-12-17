import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dayNumber, firstWeekHintFor, TUTORIAL_TASKS, welcomeTutorial } from './tutorial.svelte';

const storage = new Map<string, string>();
beforeEach(() => {
	storage.clear();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
	});
	welcomeTutorial.load(undefined);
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

	it('書いた人には2〜3日目に3行日記、4〜5日目に感情グラフ。1日目・6〜7日目・8日目からは出さない', () => {
		const hints = [1, 2, 3, 4, 5, 6, 7, 8].map((day) => firstWeekHintFor(posted, on(day)));
		expect(hints).toEqual([
			undefined,
			'trilines',
			'trilines',
			'mood',
			'mood',
			undefined,
			undefined,
			undefined,
		]);
	});

	it('使わなかった案内や閉じた案内を、6〜7日目へ繰り越さない', () => {
		const untouched = { ...posted, used: [], closedOn: on(5) };
		for (const day of [6, 7]) expect(firstWeekHintFor(untouched, on(day))).toBeUndefined();
		// 3行日記を使わなかった人も、4日目は感情グラフになる。
		expect(firstWeekHintFor({ ...posted, closedOn: on(3) }, on(4))).toBe('mood');
	});

	it('まだ書いていない人には出さない', () => {
		const saved = { done: ['reaction' as const, 'card' as const], startedOn: start };
		for (const day of [2, 3, 4, 5, 6, 7]) expect(firstWeekHintFor(saved, on(day))).toBeUndefined();
	});

	it('登録日の無い記録（以前から使っている人）と、もう表示しないを選んだ人には出さない', () => {
		for (const day of [2, 4]) {
			expect(firstWeekHintFor({ done: ['post'] }, on(day))).toBeUndefined();
			expect(firstWeekHintFor({ ...posted, dismissed: true }, on(day))).toBeUndefined();
			expect(firstWeekHintFor(null, on(day))).toBeUndefined();
		}
	});

	it('閉じた日は出さず、翌日はまた出す。使った案内は翌日も出さない', () => {
		expect(firstWeekHintFor({ ...posted, closedOn: on(2) }, on(2))).toBeUndefined();
		expect(firstWeekHintFor({ ...posted, closedOn: on(2) }, on(3))).toBe('trilines');
		expect(firstWeekHintFor({ ...posted, used: ['trilines'] }, on(3))).toBeUndefined();
		expect(firstWeekHintFor({ ...posted, closedOn: on(4) }, on(5))).toBe('mood');
		expect(firstWeekHintFor({ ...posted, used: ['mood'] }, on(5))).toBeUndefined();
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
});
