import { describe, expect, it } from 'vitest';
import {
	IMAGE_HEIGHT,
	IMAGE_WIDTH,
	PIXEL_SCALE,
	botNowImageFileName,
	placeBody,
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
});
