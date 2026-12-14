import { describe, expect, it } from 'vitest';
import { RAIN, SNOW, weatherEffect } from './weather';

describe('weatherEffect', () => {
	it('雨と雪だけを降らせる', () => {
		expect(weatherEffect('rainy')).toBe('rain');
		expect(weatherEffect('snowy')).toBe('snow');
	});

	it('晴・天気なし・知らない値では何も降らせない', () => {
		for (const value of ['sunny', null, undefined, '', 'cloudy', 'RAINY', 1]) {
			expect(weatherEffect(value)).toBeUndefined();
		}
	});
});

describe('粒の配置', () => {
	it.each([
		['雨', RAIN],
		['雪', SNOW],
	])('%sの粒は空の幅に散らばり、最初から落ちている途中で始まる', (_, list) => {
		expect(list.length).toBeGreaterThan(10);
		for (const p of list) {
			expect(p.x).toBeGreaterThan(0);
			expect(p.x).toBeLessThan(1);
			expect(p.duration).toBeGreaterThan(0);
			expect(p.delay).toBeLessThanOrEqual(0);
			expect(-p.delay).toBeLessThan(p.duration);
		}
		// 区画ごとに1粒なので、左右どちらかに片寄らない。
		const left = list.filter((p) => p.x < 0.5).length;
		expect(Math.abs(left * 2 - list.length)).toBeLessThanOrEqual(1);
	});
});
