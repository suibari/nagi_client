import { getEmojiExplanations } from '$lib/api/appview';
import type {
	EmojiExplanationText,
	EmojiExplanationVersions,
	EmojiExplanationView,
} from '$lib/api/types';
import type { Locale } from '$lib/i18n/i18n.svelte';

/**
 * カスタム絵文字の解説（EMOJI-09・API-32）の取得。ホバー・フォーカス・長押しで初めて引き、
 * 短い間に来た問い合わせを1回にまとめる。結果はページを開いている間だけメモリに持つ。
 * ここで持つのはホバー・長押しに出す短い版だけ（長い版はえもじずかんが一覧と一緒に受け取る）。
 * えもじずかんなど別の応答で届いた解説も remember で受け取り、ホバーとずかんで版を揃える（emoji-tags D11）。
 */
export type EmojiExplanation = EmojiExplanationText;

/** この間に来た問い合わせを1回にまとめる。ホバーで次々に絵文字をなぞったときの分。 */
export const BATCH_WINDOW_MS = 80;
/** lexicon の maxLength と同じ。 */
export const QUERY_CHUNK = 50;
/** 解説の無い絵文字は、ワーカーが後から書くので、しばらくしたら問い直す。 */
export const MISSING_TTL_MS = 10 * 60_000;
/** 失敗した絵文字は、続けてホバーしても少しの間は問い直さない。 */
export const FAILED_TTL_MS = 30_000;

/** seq は控えた順。問い合わせの途中で別の応答から新しい版を控えたら、遅れて届いた応答で戻さない。 */
type Entry = { explanation: EmojiExplanation | null; until: number; seq: number };
type Waiter = (explanation: EmojiExplanation | null) => void;
type Fetcher = (uris: string[]) => Promise<{ explanations: EmojiExplanationView[] }>;

export class EmojiExplanations {
	#entries = new Map<string, Entry>();
	#pending = new Map<string, Waiter[]>();
	#timer: ReturnType<typeof setTimeout> | undefined;
	#seq = 0;

	constructor(
		private readonly fetcher: Fetcher = getEmojiExplanations,
		private readonly now: () => number = Date.now,
	) {}

	/** 手元にある解説。無い・まだ引いていない・期限切れなら undefined。 */
	cached(uri: string): EmojiExplanation | null | undefined {
		const entry = this.#entries.get(uri);
		if (!entry || entry.until <= this.now()) return undefined;
		return entry.explanation;
	}

	/**
	 * 別の応答（えもじずかんの一覧・検索・詳細、おすすめ）で受け取った解説を控え、手元の版を置き換える。
	 * null は、その応答で解説が無かったこと。問い合わせて無かったときと同じく、しばらくしたら問い直す。
	 */
	remember(uri: string, explanation: EmojiExplanation | null) {
		this.#entries.set(uri, this.#entry(explanation, true, ++this.#seq));
	}

	#entry(explanation: EmojiExplanation | null, answered: boolean, seq: number): Entry {
		const until = explanation
			? Number.POSITIVE_INFINITY
			: this.now() + (answered ? MISSING_TTL_MS : FAILED_TTL_MS);
		return { explanation, until, seq };
	}

	/** 解説を引く。解説が無い・失敗したときは null。 */
	get(uri: string): Promise<EmojiExplanation | null> {
		const cached = this.cached(uri);
		if (cached !== undefined) return Promise.resolve(cached);
		return new Promise((resolve) => {
			const waiters = this.#pending.get(uri);
			if (waiters) waiters.push(resolve);
			else this.#pending.set(uri, [resolve]);
			this.#timer ??= setTimeout(() => void this.#flush(), BATCH_WINDOW_MS);
		});
	}

	async #flush() {
		this.#timer = undefined;
		const batch = this.#pending;
		this.#pending = new Map();
		const uris = [...batch.keys()];
		for (let i = 0; i < uris.length; i += QUERY_CHUNK) {
			const chunk = uris.slice(i, i + QUERY_CHUNK);
			const seq = ++this.#seq;
			let found: Map<string, EmojiExplanation> | undefined;
			try {
				const { explanations } = await this.fetcher(chunk);
				found = new Map(explanations.map(({ uri, short }) => [uri, short]));
			} catch {
				found = undefined;
			}
			for (const uri of chunk) {
				const newer = this.#entries.get(uri);
				if (newer && newer.seq > seq) {
					for (const resolve of batch.get(uri) ?? []) resolve(newer.explanation);
					continue;
				}
				const explanation = found?.get(uri) ?? null;
				this.#entries.set(uri, this.#entry(explanation, Boolean(found), seq));
				for (const resolve of batch.get(uri) ?? []) resolve(explanation);
			}
		}
	}
}

/** 解説付きの応答（ずかんの1件・詳細・似た絵文字）から、ホバーに使う短い版を控える。 */
export function rememberExplanations(
	items: Iterable<{ emoji?: { uri?: string }; explanation?: EmojiExplanationVersions } | undefined>,
	cache: Pick<EmojiExplanations, 'remember'> = emojiExplanations,
) {
	for (const item of items) {
		const uri = item?.emoji?.uri;
		if (!uri) continue;
		if (!item.explanation) cache.remember(uri, null);
		// 短い版を持たない応答では、手元の版を消さない。
		else if (item.explanation.short) cache.remember(uri, item.explanation.short);
	}
}

export const explanationText = (explanation: EmojiExplanation, locale: Locale): string =>
	locale === 'en' ? explanation.en : explanation.ja;

export const emojiExplanations = new EmojiExplanations();
