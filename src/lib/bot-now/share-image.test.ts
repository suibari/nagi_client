import { describe, expect, it } from 'vitest';
import { RAIN, SNOW } from './weather';
import {
	IMAGE_HEIGHT,
	IMAGE_WIDTH,
	PIXEL_SCALE,
	botNowImageFileName,
	placeBody,
	placeParticles,
	spriteRect,
} from './share-image';

describe('いまのbotたんの画像（UI-18）', () => {
	it('ファイル名は日本時間の押した時刻にする', () => {
		expect(botNowImageFileName(new Date('2026-12-10T15:04:00Z'))).toBe(
			'nagi-bot-now-20261211-0004.png',
		);
		expect(botNowImageFileName(new Date('2026-01-02T03:09:59Z'))).toBe(
			'nagi-bot-now-20260102-1209.png',
		);
	});

	it('ドット絵は整数倍で下端の中央にそろえる', () => {
		expect(Number.isInteger(PIXEL_SCALE)).toBe(true);
		const rect = spriteRect({ width: 128, height: 128 });
		expect(rect.width).toBe(128 * PIXEL_SCALE);
		expect(rect.y + rect.height).toBe(IMAGE_HEIGHT);
		expect(rect.x * 2 + rect.width).toBe(IMAGE_WIDTH);
	});

	it('太陽と月は画面と同じく左右に余白を取った弧に置く', () => {
		const rise = placeBody({ x: 0, y: 1 });
		const noon = placeBody({ x: 0.5, y: 0 });
		const set = placeBody({ x: 1, y: 1 });
		expect(rise.x).toBe(Math.round(IMAGE_WIDTH * 0.06));
		expect(set.x).toBe(Math.round(IMAGE_WIDTH * 0.94));
		expect(noon.x).toBe(IMAGE_WIDTH / 2);
		expect(noon.y).toBeLessThan(rise.y);
		expect(rise.y).toBeLessThan(spriteRect({ width: 128, height: 128 }).y + 128 * PIXEL_SCALE);
	});

	it.each([
		['rain', RAIN],
		['snow', SNOW],
	] as const)('%s の粒は画面と同じ表から、ドットの格子に合わせて空に散らばる', (effect, list) => {
		const placed = placeParticles(effect);
		expect(placed).toHaveLength(list.length);
		for (const at of placed) {
			expect(Math.abs(at.x % PIXEL_SCALE)).toBe(0);
			expect(Math.abs(at.y % PIXEL_SCALE)).toBe(0);
			expect(at.x).toBeGreaterThanOrEqual(0);
			expect(at.x).toBeLessThan(IMAGE_WIDTH);
			expect(at.y).toBeGreaterThanOrEqual(-8 * PIXEL_SCALE);
			expect(at.y).toBeLessThanOrEqual(IMAGE_HEIGHT);
		}
		// 止めた位置が上下に散らばり、一列に並ばない。
		const ys = placed.map((at) => at.y);
		expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(IMAGE_HEIGHT / 2);
	});
});
