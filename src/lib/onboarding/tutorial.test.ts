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

	it('書いた人には4〜5日目に3行日記、6〜7日目に感情グラフ。2〜3日目と8日目からは出さない', () => {
		const hints = [1, 2, 3, 4, 5, 6, 7, 8].map((day) => firstWeekHintFor(posted, on(day)));
		expect(hints).toEqual([
			undefined,
			undefined,
			undefined,
			'trilines',
			'trilines',
			'mood',
			'mood',
			undefined,
		]);
	});

	it('まだ書いていない人には出さない', () => {
		const saved = { done: ['reaction' as const, 'card' as const], startedOn: start };
		for (const day of [4, 5, 6, 7]) expect(firstWeekHintFor(saved, on(day))).toBeUndefined();
	});

	it('登録日の無い記録（以前から使っている人）と、もう表示しないを選んだ人には出さない', () => {
		expect(firstWeekHintFor({ done: ['post'] }, on(4))).toBeUndefined();
		expect(firstWeekHintFor({ ...posted, dismissed: true }, on(4))).toBeUndefined();
		expect(firstWeekHintFor(null, on(4))).toBeUndefined();
	});

	it('閉じた日は出さず、翌日はまた出す。使った案内は翌日も出さない', () => {
		expect(firstWeekHintFor({ ...posted, closedOn: on(4) }, on(4))).toBeUndefined();
		expect(firstWeekHintFor({ ...posted, closedOn: on(4) }, on(5))).toBe('trilines');
		expect(firstWeekHintFor({ ...posted, used: ['trilines'] }, on(5))).toBeUndefined();
		expect(firstWeekHintFor({ ...posted, used: ['mood'] }, on(6))).toBeUndefined();
	});

	it('始めた日を記録に残し、閉じた日と使った案内を保存する', () => {
		welcomeTutorial.start('did:plc:new', start);
		welcomeTutorial.markDone('post');
		welcomeTutorial.today = on(4);
		expect(welcomeTutorial.hint).toBe('trilines');
		welcomeTutorial.closeHintToday();
		expect(welcomeTutorial.hint).toBeUndefined();
		welcomeTutorial.today = on(5);
		expect(welcomeTutorial.hint).toBe('trilines');
		welcomeTutorial.markHintUsed('trilines');
		expect(welcomeTutorial.hint).toBeUndefined();
		const saved = JSON.parse(storage.get('nagi-welcome-tutorial:did:plc:new') ?? '{}');
		expect(saved).toMatchObject({ startedOn: start, closedOn: on(4), used: ['trilines'] });
	});
});
