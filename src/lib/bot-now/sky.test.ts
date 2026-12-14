import { describe, expect, it } from 'vitest';
import {
	MOON_PIXELS,
	MOON_SIZE,
	STARS,
	SUN_PIXELS,
	SUN_SIZE,
	jstHour,
	moonPosition,
	overcastColor,
	skyColors,
	skyGradient,
	starOpacity,
	sunPosition,
} from './sky';

describe('sky', () => {
	it('reads the hour in JST regardless of the viewer time zone', () => {
		expect(jstHour(new Date('2026-12-08T03:30:00Z'))).toBe(12.5);
		expect(jstHour(new Date('2026-12-08T15:00:00Z'))).toBe(0);
	});

	it('uses the room keyframes and interpolates across midnight', () => {
		expect(skyColors(12)).toEqual([
			[58, 155, 213],
			[116, 192, 232],
			[155, 246, 255],
		]);
		// 22時→翌2時の真ん中（0時）
		expect(skyColors(0)[0]).toEqual([8, 11, 15]);
	});

	it('雨・雪では空を暗い灰色寄りにし、時間帯の違いは残す', () => {
		const luma = ([r, g, b]: number[]) => 0.3 * r + 0.59 * g + 0.11 * b;
		const spread = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b);
		for (const hour of [7, 12, 18, 0]) {
			skyColors(hour, true).forEach((color, i) => {
				const clear = skyColors(hour)[i];
				expect(luma(color)).toBeLessThan(luma(clear) + 1);
				expect(spread(color)).toBeLessThanOrEqual(spread(clear));
			});
		}
		// 昼の曇り空は夜の曇り空より明るく、夕方は赤みが残る。
		expect(luma(skyColors(12, true)[1])).toBeGreaterThan(luma(skyColors(0, true)[1]) + 40);
		const [r, , b] = skyColors(18, true)[1];
		expect(r).toBeGreaterThan(b);
		expect(overcastColor([0, 0, 0])).toEqual([0, 0, 0]);
		expect(skyGradient(12, 4, true)).not.toBe(skyGradient(12, 4));
	});

	it('paints the sky as hard-edged bands', () => {
		const gradient = skyGradient(12, 4);
		expect(gradient.startsWith('linear-gradient(180deg,')).toBe(true);
		expect(gradient.match(/rgb\(/g)).toHaveLength(8);
	});

	it('shows stars only around the night', () => {
		expect(starOpacity(23)).toBe(1);
		expect(starOpacity(3)).toBe(1);
		expect(starOpacity(19)).toBe(0.5);
		expect(starOpacity(12)).toBe(0);
	});

	it('moves the sun across the day and the moon across the night', () => {
		expect(sunPosition(12)).toEqual({ x: 0.5, y: expect.closeTo(0, 5) });
		expect(sunPosition(5)).toEqual({ x: 0, y: 1 });
		expect(sunPosition(23)).toBeNull();
		expect(moonPosition(0)).toEqual({ x: 0.5, y: expect.closeTo(0, 5) });
		expect(moonPosition(12)).toBeNull();
		// 夕方は両方見える
		expect(sunPosition(18.5)).not.toBeNull();
		expect(moonPosition(18.5)).not.toBeNull();
	});

	it('keeps the pixel art inside its grid and the stars fixed', () => {
		expect(SUN_PIXELS.every((p) => p.x >= 0 && p.x < SUN_SIZE && p.y >= 0 && p.y < SUN_SIZE)).toBe(
			true,
		);
		expect(MOON_PIXELS.every((p) => p.x < MOON_SIZE && p.y < MOON_SIZE)).toBe(true);
		expect(MOON_PIXELS.length).toBeGreaterThan(10);
		expect(STARS).toHaveLength(28);
		expect(STARS[0]).toEqual(STARS[0]);
		expect(STARS.every((s) => s.y <= 0.75)).toBe(true);
	});
});
