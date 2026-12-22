import { getEmojiExplanations } from '$lib/api/appview';
import type { EmojiExplanationText, EmojiExplanationView } from '$lib/api/types';
import type { Locale } from '$lib/i18n/i18n.svelte';

/**
 * カスタム絵文字の解説（EMOJI-09・API-32）の取得。ホバー・フォーカス・長押しで初めて引き、
 * 短い間に来た問い合わせを1回にまとめる。結果はページを開いている間だけメモリに持つ。
 * ここで持つのはホバー・長押しに出す短い版だけ（長い版はえもじずかんが一覧と一緒に受け取る）。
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

type Entry = { explanation: EmojiExplanation | null; until: number };
type Waiter = (explanation: EmojiExplanation | null) => void;
type Fetcher = (uris: string[]) => Promise<{ explanations: EmojiExplanationView[] }>;

export class EmojiExplanations {
	#entries = new Map<string, Entry>();
	#pending = new Map<string, Waiter[]>();
	#timer: ReturnType<typeof setTimeout> | undefined;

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

	/** 別の応答で受け取った解説を控える。控えた絵文字は問い直さない。 */
	remember(uri: string, explanation: EmojiExplanation) {
		this.#entries.set(uri, { explanation, until: Number.POSITIVE_INFINITY });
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
			let found: Map<string, EmojiExplanation> | undefined;
			try {
				const { explanations } = await this.fetcher(chunk);
				found = new Map(explanations.map(({ uri, short }) => [uri, short]));
			} catch {
				found = undefined;
			}
			const now = this.now();
			for (const uri of chunk) {
				const explanation = found?.get(uri) ?? null;
				this.#entries.set(uri, {
					explanation,
					until: explanation
						? Number.POSITIVE_INFINITY
						: now + (found ? MISSING_TTL_MS : FAILED_TTL_MS),
				});
				for (const resolve of batch.get(uri) ?? []) resolve(explanation);
			}
		}
	}
}

export const explanationText = (explanation: EmojiExplanation, locale: Locale): string =>
	locale === 'en' ? explanation.en : explanation.ja;

export const emojiExplanations = new EmojiExplanations();
