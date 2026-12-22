import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmojiExplanationView } from '$lib/api/types';

vi.mock('$lib/api/appview', () => ({ getEmojiExplanations: vi.fn() }));

import {
	BATCH_WINDOW_MS,
	EmojiExplanations,
	FAILED_TTL_MS,
	MISSING_TTL_MS,
	explanationText,
	rememberExplanations,
} from './explanations';

const uri = (name: string) => `at://did:plc:maker/blue.moji.collection.item/${name}`;
const zannen = {
	ja: 'がっかりしたときに使うよ。',
	en: '"Zannen" means "what a pity."',
};
/** 長い版はえもじずかんで使う。ホバーには短い版だけを渡す。 */
const zannenLong = {
	ja: 'がっかりしたときに使うよ。次はきっと大丈夫だよ！',
	en: '"Zannen" means "what a pity." Use it when things did not go well. Next time will be better!',
};

describe('絵文字の解説の取得（EMOJI-09）', () => {
	let now = 0;
	beforeEach(() => {
		vi.useFakeTimers();
		now = 1_000;
	});
	afterEach(() => vi.useRealTimers());

	it('短い間の問い合わせを1回にまとめ、解説のある分だけ返す', async () => {
		const fetcher = vi.fn(async (uris: string[]) => ({
			explanations: uris
				.filter((item) => item === uri('zannen'))
				.map((item) => ({ uri: item, short: zannen, long: zannenLong })),
		}));
		const explanations = new EmojiExplanations(fetcher, () => now);
		const a = explanations.get(uri('zannen'));
		const b = explanations.get(uri('plain'));
		const c = explanations.get(uri('zannen'));
		await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS);
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(fetcher).toHaveBeenCalledWith([uri('zannen'), uri('plain')]);
		expect(await a).toEqual(zannen);
		expect(await b).toBeNull();
		expect(await c).toEqual(zannen);
	});

	it('一度引いた解説は問い合わせ直さない', async () => {
		const fetcher = vi.fn(async () => ({
			explanations: [{ uri: uri('zannen'), short: zannen, long: zannenLong }],
		}));
		const explanations = new EmojiExplanations(fetcher, () => now);
		const first = explanations.get(uri('zannen'));
		await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS);
		await first;
		now += MISSING_TTL_MS * 10;
		expect(await explanations.get(uri('zannen'))).toEqual(zannen);
		expect(fetcher).toHaveBeenCalledTimes(1);
	});

	it('解説の無い絵文字は、しばらくしたら問い直す', async () => {
		const fetcher = vi.fn(async () => ({ explanations: [] }));
		const explanations = new EmojiExplanations(fetcher, () => now);
		const first = explanations.get(uri('plain'));
		await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS);
		expect(await first).toBeNull();
		expect(explanations.cached(uri('plain'))).toBeNull();
		now += MISSING_TTL_MS;
		const again = explanations.get(uri('plain'));
		await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS);
		await again;
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it('失敗は解説なしとして扱い、少し待ってから問い直す', async () => {
		const fetcher = vi.fn(async () => {
			throw new Error('offline');
		});
		const explanations = new EmojiExplanations(fetcher, () => now);
		const first = explanations.get(uri('zannen'));
		await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS);
		expect(await first).toBeNull();
		expect(explanations.cached(uri('zannen'))).toBeNull();
		now += FAILED_TTL_MS;
		expect(explanations.cached(uri('zannen'))).toBeUndefined();
	});

	it('50件ずつに分けて問い合わせる', async () => {
		const fetcher = vi.fn(async (_uris: string[]) => ({
			explanations: [] as EmojiExplanationView[],
		}));
		const explanations = new EmojiExplanations(fetcher, () => now);
		const all = Array.from({ length: 51 }, (_, i) => explanations.get(uri(`e${i}`)));
		await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS);
		await Promise.all(all);
		expect(fetcher.mock.calls.map(([uris]) => uris.length)).toEqual([50, 1]);
	});

	describe('別の応答で届いた版に揃える（#480）', () => {
		const revised = { ja: '直したあとの解説だよ。', en: 'The revised explanation.' };

		it('ホバーで引いた後に、ずかんで直した版を受け取ったら、ホバーも直した版を出す', async () => {
			const fetcher = vi.fn(async () => ({
				explanations: [{ uri: uri('zannen'), short: zannen, long: zannenLong }],
			}));
			const explanations = new EmojiExplanations(fetcher, () => now);
			const first = explanations.get(uri('zannen'));
			await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS);
			expect(await first).toEqual(zannen);

			explanations.remember(uri('zannen'), revised);
			expect(await explanations.get(uri('zannen'))).toEqual(revised);
			expect(fetcher).toHaveBeenCalledTimes(1);
		});

		it('ずかんで解説が無くなっていたら、ホバーでも出さず、しばらくしたら問い直す', async () => {
			const fetcher = vi.fn(async () => ({ explanations: [] as EmojiExplanationView[] }));
			const explanations = new EmojiExplanations(fetcher, () => now);
			explanations.remember(uri('zannen'), zannen);
			explanations.remember(uri('zannen'), null);
			expect(await explanations.get(uri('zannen'))).toBeNull();
			expect(fetcher).not.toHaveBeenCalled();
			now += MISSING_TTL_MS;
			expect(explanations.cached(uri('zannen'))).toBeUndefined();
		});

		it('問い合わせの途中で直した版を受け取ったら、遅れて届いた古い版で戻さない', async () => {
			let answer!: (value: { explanations: EmojiExplanationView[] }) => void;
			const fetcher = vi.fn(
				() =>
					new Promise<{ explanations: EmojiExplanationView[] }>((resolve) => (answer = resolve)),
			);
			const explanations = new EmojiExplanations(fetcher, () => now);
			const hover = explanations.get(uri('zannen'));
			await vi.advanceTimersByTimeAsync(BATCH_WINDOW_MS);
			expect(fetcher).toHaveBeenCalledTimes(1);

			explanations.remember(uri('zannen'), revised);
			answer({ explanations: [{ uri: uri('zannen'), short: zannen, long: zannenLong }] });
			expect(await hover).toEqual(revised);
			expect(explanations.cached(uri('zannen'))).toEqual(revised);
		});

		it('応答の1件ごとに短い版を控え、解説の無い1件は無いとして控える', () => {
			const remember = vi.fn();
			rememberExplanations(
				[
					{ emoji: { uri: uri('zannen') }, explanation: { short: revised, long: zannenLong } },
					{ emoji: { uri: uri('plain') } },
					// 短い版を持たない古い応答では、手元の版を消さない。
					{ emoji: { uri: uri('old') }, explanation: { long: zannenLong } as never },
					undefined,
				],
				{ remember },
			);
			expect(remember.mock.calls).toEqual([
				[uri('zannen'), revised],
				[uri('plain'), null],
			]);
		});
	});

	it('表示言語で日英を切り替える', () => {
		expect(explanationText(zannen, 'ja')).toBe(zannen.ja);
		expect(explanationText(zannen, 'en')).toBe(zannen.en);
	});
});
