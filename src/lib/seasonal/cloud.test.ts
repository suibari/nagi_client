import { describe, expect, it } from 'vitest';
import { weekRange } from './cloud';

describe('週の範囲', () => {
	it('週の範囲を月をまたいで書く', () => {
		expect(weekRange('2026-07-27', 'ja')).toBe('7/27〜8/2');
	});
});
