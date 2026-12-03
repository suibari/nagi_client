import { describe, expect, it } from 'vitest';
import { cloudOrder, weekRange } from './cloud';

describe('ワードクラウドの並び', () => {
	it('1位を中央に置き、左右へ交互に積む', () => {
		expect(cloudOrder([1, 2, 3, 4, 5])).toEqual([4, 2, 1, 3, 5]);
	});
	it('週の範囲を月をまたいで書く', () => {
		expect(weekRange('2026-07-27', 'ja')).toBe('7/27〜8/2');
	});
});
