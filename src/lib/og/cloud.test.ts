import { describe, expect, it } from 'vitest';
import {
	CLOUD_AVATAR_PX,
	estimateTextWidth,
	layoutAvatars,
	layoutCloud,
	layoutWords,
} from './cloud';

describe('ワードクラウドの配置', () => {
	it('重ならずに並べ、同じ入力なら同じ配置になる', () => {
		const items = Array.from({ length: 30 }, (_, i) => ({
			width: 40 + (i % 7) * 12,
			height: 20 + (i % 3) * 8,
		}));
		const a = layoutCloud(items);
		const b = layoutCloud(items);
		expect(a).toEqual(b);
		for (let i = 0; i < a.placed.length; i++)
			for (let j = i + 1; j < a.placed.length; j++) {
				const p = a.placed[i];
				const q = a.placed[j];
				const apart =
					p.x + p.width <= q.x ||
					q.x + q.width <= p.x ||
					p.y + p.height <= q.y ||
					q.y + q.height <= p.y;
				expect(apart).toBe(true);
			}
	});
	it('いちばん大きいものを中央に置く', () => {
		const layout = layoutWords([
			{ term: 'ねこ', weight: 2 },
			{ term: 'カレー', weight: 5 },
			{ term: 'さんぽ', weight: 1 },
		]);
		const big = layout.placed[1];
		const cx = big.x + big.width / 2;
		expect(Math.abs(cx - layout.width / 2)).toBeLessThan(layout.width * 0.25);
	});
	it('全角は1文字1em、半角は0.6emで見積もる', () => {
		expect(estimateTextWidth('ねこ', 10)).toBe(20);
		expect(estimateTextWidth('ab', 10)).toBe(12);
	});
	it('アバターは大きさの段階ごとの直径の正方形で、大きい人を中央に置く', () => {
		const layout = layoutAvatars([{ weight: 1 }, { weight: 5 }, { weight: 3 }]);
		expect(layout.placed.map((p) => p.width)).toEqual([
			CLOUD_AVATAR_PX[1],
			CLOUD_AVATAR_PX[5],
			CLOUD_AVATAR_PX[3],
		]);
		expect(layout.placed.every((p) => p.width === p.height)).toBe(true);
		const big = layout.placed[1];
		expect(Math.abs(big.x + big.width / 2 - layout.width / 2)).toBeLessThan(layout.width * 0.25);
	});
});
