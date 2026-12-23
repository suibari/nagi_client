import {
	ApiRequestError,
	isAuthorizationError,
	isNotImplementedError,
	suggestEmojis,
} from '$lib/api/appview';
import type { EmojiExplanationText, EmojiView } from '$lib/api/types';
import { withoutMutedEmojis } from '$lib/mute/mutes.svelte';
import { currentFeatureEnabled } from '$lib/preferences/feature-switches';
import { isAppviewOwnedUri } from '$lib/post/appview-uri';
import { emojiExplanations } from './explanations';
import { withoutHiddenEmojis } from './hiddenEmoji';

/** リアクションのパレットの「おすすめ」に出す数の上限。実際はパレットの1行の列数までに切る（EMOJI-15）。 */
export const SUGGESTION_COUNT = 6;
/** 同じ投稿の候補を手元に持つ時間。開き直すたびに AppView の埋め込みを回さない。 */
export const SUGGESTION_TTL_MS = 5 * 60_000;
/** 除いた後に上限まで残るよう、多めに頼む分。列数で変えないのは、応答を同じ投稿で使い回すため。 */
const SUGGESTION_SPARE = 5;
const SUGGESTION_LIMIT_MAX = 20;

export type ReactionSuggestion = { emoji: EmojiView; explanation?: EmojiExplanationText };

/**
 * 「おすすめ」の行の状態。`unavailable` は行ごと出さない（API が無い・権限の無いセッション、API-38）。
 * `ready` の items は除いた後の全件で、表示側が画像を読めない分を除いてから列数に切る。
 */
export type ReactionSuggestionState =
	| { kind: 'loading' }
	| { kind: 'ready'; items: ReactionSuggestion[] }
	| { kind: 'failed' }
	| { kind: 'unavailable' };

/** AppView の suggestEmojis が受け付ける、PDS にある Nagi の投稿（ブログを含む）か。こっそりは AppView の DID 配下。 */
export function isSuggestableReactionUri(uri: string): boolean {
	return /^at:\/\/[^/]+\/com\.suibari\.nagi\.post\/[^/]+$/.test(uri) && !isAppviewOwnedUri(uri);
}

/** 自分が付けた絵文字・ミュート・全体非表示を除く。同じ絵文字は1つにする。 */
export function pickReactionSuggestions(
	items: readonly ReactionSuggestion[],
	exclude: ReadonlySet<string>,
): ReactionSuggestion[] {
	const visible = new Set(
		withoutHiddenEmojis(withoutMutedEmojis(items.map(({ emoji }) => emoji))).map(
			(emoji) => emoji.uri,
		),
	);
	const seen = new Set<string>();
	return items.filter(({ emoji }) => {
		if (!visible.has(emoji.uri) || exclude.has(emoji.uri) || seen.has(emoji.uri)) return false;
		seen.add(emoji.uri);
		return true;
	});
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

type Fetcher = typeof suggestEmojis;
type ExplanationCache = Pick<typeof emojiExplanations, 'remember'>;

export class ReactionSuggestions {
	#cache = new Map<string, { until: number; items: ReactionSuggestion[] }>();

	constructor(
		private readonly fetcher: Fetcher = suggestEmojis,
		private readonly explanations: ExplanationCache = emojiExplanations,
		private readonly now: () => number = Date.now,
		/** おたすけを止めているあいだは「おすすめ」の行ごと出さない（EMOJI-15）。 */
		private readonly enabled: () => boolean = () => currentFeatureEnabled('postAssist'),
	) {}

	/** パレットを開いたときに呼ぶ。中断されたときだけ投げる。 */
	async load(opts: {
		viewer: string;
		uri: string;
		exclude: readonly string[];
		signal?: AbortSignal;
	}): Promise<Exclude<ReactionSuggestionState, { kind: 'loading' }>> {
		if (!this.enabled()) return { kind: 'unavailable' };
		const exclude = new Set(opts.exclude);
		const key = `${opts.viewer} ${opts.uri}`;
		const cached = this.#cache.get(key);
		if (cached && cached.until > this.now())
			return { kind: 'ready', items: pickReactionSuggestions(cached.items, exclude) };
		let items: ReactionSuggestion[];
		try {
			const limit = Math.min(
				SUGGESTION_LIMIT_MAX,
				SUGGESTION_COUNT + exclude.size + SUGGESTION_SPARE,
			);
			({ emojis: items } = await this.fetcher({ uri: opts.uri, limit }, opts.signal));
		} catch (error) {
			if (isAbort(error)) throw error;
			// 見えない・削除した投稿は、合う絵文字が無いのと同じに見せる。
			if (error instanceof ApiRequestError && error.code === 'NotFound') items = [];
			else if (isNotImplementedError(error) || isAuthorizationError(error))
				return { kind: 'unavailable' };
			else return { kind: 'failed' };
		}
		for (const { emoji, explanation } of items)
			if (explanation) this.explanations.remember(emoji.uri, explanation);
		this.#cache.set(key, { until: this.now() + SUGGESTION_TTL_MS, items });
		return { kind: 'ready', items: pickReactionSuggestions(items, exclude) };
	}
}

export const reactionSuggestions = new ReactionSuggestions();
