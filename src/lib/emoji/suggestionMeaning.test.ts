import { describe, expect, it, vi } from 'vitest';
import type { EmojiView } from '$lib/api/types';

vi.mock('$lib/api/appview', () => ({ getEmojiExplanations: vi.fn() }));

import type { EmojiSuggestion } from './emojiSearch';
import type { EmojiExplanation } from './explanations';
import {
	SuggestionMeaningTracker,
	suggestionMeaningText,
	type EmojiMeaningSource,
	type SuggestionMeaningState,
} from './suggestionMeaning';

const uriOf = (name: string) => `at://did:plc:maker/blue.moji.collection.item/${name}`;
const custom = (name: string): EmojiSuggestion => ({
	kind: 'custom',
	emoji: {
		uri: uriOf(name),
		cid: `bafy-${name}`,
		did: 'did:plc:maker',
		name: `:${name}:`,
		url: `/api/emoji-asset/${name}`,
		mediaType: 'image/png',
	} as EmojiView,
});
const unicode: EmojiSuggestion = { kind: 'unicode', emoji: '🐱', label: 'ねこ' } as EmojiSuggestion;
const neko: EmojiExplanation = { ja: 'ねこが好きなときに使うよ。', en: '"Neko" means "cat."' };

/** get を手で解決できる出どころ。 */
function source(cached: Record<string, EmojiExplanation | null> = {}) {
	const resolvers = new Map<
		string,
		{ resolve: (v: EmojiExplanation | null) => void; reject: (e: unknown) => void }
	>();
	const get = vi.fn(
		(uri: string) =>
			new Promise<EmojiExplanation | null>((resolve, reject) =>
				resolvers.set(uri, { resolve, reject }),
			),
	);
	const value: EmojiMeaningSource = { cached: (uri) => cached[uri], get };
	return { value, get, resolvers };
}

function track(src: EmojiMeaningSource) {
	const states: SuggestionMeaningState[] = [];
	const tracker = new SuggestionMeaningTracker((state) => states.push(state), src);
	return { tracker, states, last: () => states.at(-1) };
}

describe('絵文字の候補の意味（EMOJI-14）', () => {
	it('取得中は名前だけ（loading）にし、届いたら意味を足す', async () => {
		const src = source();
		const { tracker, last } = track(src.value);
		tracker.select(custom('neko'));
		expect(last()).toMatchObject({
			kind: 'custom',
			name: ':neko:',
			explanation: null,
			loading: true,
		});
		src.resolvers.get(uriOf('neko'))!.resolve(neko);
		await Promise.resolve();
		expect(last()).toMatchObject({ kind: 'custom', explanation: neko, loading: false });
	});

	it('選択の移動に追随し、移った後に届いた古い応答は捨てる', async () => {
		const src = source();
		const { tracker, last } = track(src.value);
		tracker.select(custom('neko'));
		tracker.select(custom('nemui'));
		src.resolvers.get(uriOf('neko'))!.resolve(neko);
		await Promise.resolve();
		expect(last()).toMatchObject({ name: ':nemui:', loading: true });
		src.resolvers.get(uriOf('nemui'))!.resolve(null);
		await Promise.resolve();
		expect(last()).toMatchObject({ name: ':nemui:', explanation: null, loading: false });
	});

	it('手元にある解説は問い合わせず、同じ候補の選び直しでは何もしない', () => {
		const src = source({ [uriOf('neko')]: neko });
		const { tracker, states } = track(src.value);
		tracker.select(custom('neko'));
		tracker.select(custom('neko'));
		expect(src.get).not.toHaveBeenCalled();
		expect(states).toEqual([
			{
				kind: 'custom',
				uri: uriOf('neko'),
				name: ':neko:',
				explanation: neko,
				loading: false,
			},
		]);
	});

	it('解説が無い・取得に失敗したときは名前だけにする', async () => {
		const src = source();
		const { tracker, last } = track(src.value);
		tracker.select(custom('broken'));
		src.resolvers.get(uriOf('broken'))!.reject(new Error('offline'));
		await Promise.resolve();
		await Promise.resolve();
		expect(last()).toMatchObject({ name: ':broken:', explanation: null, loading: false });
	});

	it('Unicode 絵文字や候補なしでは下端を出さず、問い合わせない', () => {
		const src = source();
		const { tracker, last } = track(src.value);
		tracker.select(unicode);
		expect(last()).toEqual({ kind: 'none' });
		tracker.select(undefined);
		expect(last()).toEqual({ kind: 'none' });
		expect(src.get).not.toHaveBeenCalled();
	});

	it('Unicode から同じカスタム絵文字へ戻ったら出し直す', () => {
		const src = source({ [uriOf('neko')]: neko });
		const { tracker, last } = track(src.value);
		tracker.select(custom('neko'));
		tracker.select(unicode);
		tracker.select(custom('neko'));
		expect(last()).toMatchObject({ kind: 'custom', explanation: neko });
	});

	it('表示言語で日英を切り替え、表示言語の解説が無ければ他方で代えない', () => {
		expect(suggestionMeaningText(neko, 'ja')).toBe(neko.ja);
		expect(suggestionMeaningText(neko, 'en')).toBe(neko.en);
		expect(suggestionMeaningText({ ja: neko.ja, en: '' }, 'en')).toBeNull();
		expect(suggestionMeaningText({ ja: '  ', en: neko.en }, 'ja')).toBeNull();
		expect(suggestionMeaningText(null, 'ja')).toBeNull();
	});
});
