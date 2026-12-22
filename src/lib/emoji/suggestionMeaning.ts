import type { EmojiSuggestion } from '$lib/emoji/emojiSearch';
import { emojiExplanations, explanationText, type EmojiExplanation } from '$lib/emoji/explanations';
import type { Locale } from '$lib/i18n/i18n.svelte';

/**
 * `:` 候補の下端に出す意味（EMOJI-14）の出どころ。今は解説の照会（emojiExplanations）を使う。
 * 検索の応答に意味が入ったら（bot-tan-core #380）ここを差し替える（change show-emoji-suggestion-meaning の design）。
 */
export type EmojiMeaningSource = Pick<typeof emojiExplanations, 'cached' | 'get'>;

/** 下端の状態。`none` は下端を出さない（候補が無い・Unicode が選ばれている）。 */
export type SuggestionMeaningState =
	| { kind: 'none' }
	| {
			kind: 'custom';
			uri: string;
			name: string;
			explanation: EmojiExplanation | null;
			loading: boolean;
	  };

/** 表示言語の解説。無い・空なら null（他方の言語では代えない）。 */
export const suggestionMeaningText = (
	explanation: EmojiExplanation | null | undefined,
	locale: Locale,
): string | null => (explanation ? explanationText(explanation, locale)?.trim() || null : null);

/** 選ばれている候補を追い、意味が届いたら知らせる。選択が移った後に届いた応答は捨てる。 */
export class SuggestionMeaningTracker {
	#uri: string | undefined;

	constructor(
		private readonly onchange: (state: SuggestionMeaningState) => void,
		private readonly source: EmojiMeaningSource = emojiExplanations,
	) {}

	select(suggestion: EmojiSuggestion | undefined) {
		if (suggestion?.kind !== 'custom') {
			this.#uri = undefined;
			this.onchange({ kind: 'none' });
			return;
		}
		const { uri, name } = suggestion.emoji;
		if (uri === this.#uri) return;
		this.#uri = uri;
		const cached = this.source.cached(uri);
		if (cached !== undefined) {
			this.onchange({ kind: 'custom', uri, name, explanation: cached, loading: false });
			return;
		}
		this.onchange({ kind: 'custom', uri, name, explanation: null, loading: true });
		void this.source.get(uri).then(
			(explanation) => {
				if (this.#uri === uri)
					this.onchange({ kind: 'custom', uri, name, explanation, loading: false });
			},
			() => {
				if (this.#uri === uri)
					this.onchange({ kind: 'custom', uri, name, explanation: null, loading: false });
			},
		);
	}
}
