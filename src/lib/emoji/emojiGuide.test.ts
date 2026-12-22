import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '$lib/api/appview';
import type { EmojiGuideItem, EmojiView } from '$lib/api/types';
import {
	guideSections,
	loadGuide,
	POPULAR_REQUEST,
	reshuffled,
	SECTION_SIZE,
	shuffled,
} from './emojiGuide';
import { emojiExplanations } from './explanations';

const emoji = (name: string): EmojiView =>
	({
		uri: `at://did:plc:maker/blue.moji.collection.item/${name}`,
		cid: `bafy-${name}`,
		did: 'did:plc:maker',
		name: `:${name}:`,
		url: `/api/emoji-asset/${name}`,
		mediaType: 'image/png',
	}) as EmojiView;
const item = (name: string, explained = true): EmojiGuideItem => ({
	emoji: emoji(name),
	...(explained
		? {
				explanation: {
					short: { ja: `${name}`, en: name },
					long: { ja: `${name}のとき`, en: `${name} means` },
				},
			}
		: {}),
});
const names = (items: EmojiGuideItem[]) => items.map((v) => v.emoji.name);
const none = () => false;

describe('guideSections (EMOJI-11)', () => {
	it('新着は新しい順のまま8個、よく使われている絵文字は手元の100個まで返す', () => {
		const recent = Array.from({ length: 12 }, (_, i) => item(`new${i}`));
		const popular = Array.from({ length: 120 }, (_, i) => item(`pop${i}`));
		const sections = guideSections({ recent, popular }, none);
		expect(names(sections.recent)).toEqual(names(recent.slice(0, SECTION_SIZE)));
		expect(names(sections.popular)).toEqual(names(popular.slice(0, POPULAR_REQUEST)));
	});

	it('ミュート・全体非表示を除き、新着に出した絵文字はよく使われている側に重ねない', () => {
		const sections = guideSections(
			{ recent: [item('a'), item('muted')], popular: [item('a'), item('b'), item('muted')] },
			(e) => e.name === ':muted:',
		);
		expect(names(sections.recent)).toEqual([':a:']);
		expect(names(sections.popular)).toEqual([':b:']);
	});

	it('回数や順位の項目は持ち込まず、欠けた応答でも空にする', () => {
		const raw = { ...item('a'), count: 12, rank: 1 } as EmojiGuideItem;
		const [visible] = guideSections({ recent: [raw] }, none).recent;
		expect(Object.keys(visible).sort()).toEqual(['emoji', 'explanation']);
		expect(guideSections(undefined, none)).toEqual({ recent: [], popular: [] });
	});

	it('shuffled は元の配列を変えない', () => {
		const list = [1, 2, 3, 4];
		shuffled(list);
		expect(list).toEqual([1, 2, 3, 4]);
	});
});

describe('reshuffled (EMOJI-11)', () => {
	const pool = Array.from({ length: 100 }, (_, i) => item(`pop${i}`));

	it('先頭の8個は、いま見えている絵文字と重ならない。顔ぶれは減らない', () => {
		const visible = pool.slice(0, SECTION_SIZE);
		const next = reshuffled(pool, visible);
		const shown = new Set(names(visible));
		expect(names(next.slice(0, SECTION_SIZE)).some((name) => shown.has(name))).toBe(false);
		expect(names(next).sort()).toEqual(names(pool).sort());
	});

	it('残りが8個に満たないときは、見えていた絵文字で埋める', () => {
		const small = pool.slice(0, 10);
		const next = reshuffled(small, small.slice(0, SECTION_SIZE));
		expect(names(next.slice(0, 2)).sort()).toEqual([':pop8:', ':pop9:']);
		expect(next).toHaveLength(10);
	});
});

describe('loadGuide (EMOJI-11)', () => {
	const view = { recent: [], popular: [item('a')] };

	it('よく使われている絵文字を100件引く', async () => {
		const fetchGuide = vi.fn(async () => view);
		expect(await loadGuide(fetchGuide)).toEqual(view);
		expect(fetchGuide.mock.calls).toEqual([[12, 100]]);
	});

	it('100件が断られたら60件で引き直す', async () => {
		const fetchGuide = vi.fn(async (_recent: number, popular: number) => {
			if (popular > 60) throw new ApiRequestError(400, 'invalid_request', 'popularLimit');
			return view;
		});
		expect(await loadGuide(fetchGuide)).toEqual(view);
		expect(fetchGuide.mock.calls).toEqual([
			[12, 100],
			[12, 60],
		]);
	});

	it('60件でも失敗したら、その失敗を投げる', async () => {
		const fetchGuide = vi.fn(async () => {
			throw new ApiRequestError(500, undefined, 'down');
		});
		await expect(loadGuide(fetchGuide)).rejects.toThrow('down');
		expect(fetchGuide).toHaveBeenCalledTimes(2);
	});

	it('受け取った解説の短い版を、ホバーの版にも反映する（#480）', async () => {
		emojiExplanations.remember(item('a').emoji.uri, { ja: '古い', en: 'old' });
		emojiExplanations.remember(item('b').emoji.uri, { ja: '古い', en: 'old' });
		await loadGuide(async () => ({ recent: [item('b', false)], popular: [item('a')] }));
		expect(emojiExplanations.cached(item('a').emoji.uri)).toEqual({ ja: 'a', en: 'a' });
		expect(emojiExplanations.cached(item('b').emoji.uri)).toBeNull();
	});

	it('回数制限では引き直さない', async () => {
		const fetchGuide = vi.fn(async () => {
			throw new ApiRequestError(429, undefined, 'limited');
		});
		await expect(loadGuide(fetchGuide)).rejects.toThrow('limited');
		expect(fetchGuide).toHaveBeenCalledTimes(1);
	});
});
