import { describe, expect, it } from 'vitest';
import { omikujiNumber, toKanjiNumber } from './omikuji';

describe('おみくじの番号', () => {
	it('漢数字にする', () => {
		expect(toKanjiNumber(3)).toBe('三');
		expect(toKanjiNumber(10)).toBe('十');
		expect(toKanjiNumber(14)).toBe('十四');
		expect(toKanjiNumber(40)).toBe('四十');
		expect(toKanjiNumber(99)).toBe('九十九');
	});
	it('同じタイトルなら同じ番号で、1〜99に収まる', () => {
		const n = omikujiNumber('よきかな大吉');
		expect(n).toBe(omikujiNumber('よきかな大吉'));
		expect(n).toBeGreaterThanOrEqual(1);
		expect(n).toBeLessThanOrEqual(99);
	});
});
