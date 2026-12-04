import { get } from 'svelte/store';
import { getOperatorHiddenEmojis } from '$lib/api/appview';
import { session } from '$lib/oauth/session.svelte';

/**
 * 運営が全体非表示にした絵文字（作者単位を含む）のうち、手元で確かめたもの（MOD-07・API-21）。
 * 本人のPDSの絵文字と、端末のお気に入り・最近は AppView を通らず operatorHidden が付かないので、
 * URI を渡して照会する。照会が届く前と失敗したときは、アカウントごとの端末の控えを使う。
 */
export const operatorHiddenEmojiCacheKey = (did: string) => `nagi:operator-hidden-emojis:v1:${did}`;

/** lexicon の maxLength と同じ。 */
const QUERY_CHUNK = 50;

function loadCache(did: string): string[] {
	try {
		const parsed: unknown = JSON.parse(
			localStorage.getItem(operatorHiddenEmojiCacheKey(did)) ?? '[]',
		);
		return Array.isArray(parsed) ? parsed.filter((uri) => typeof uri === 'string') : [];
	} catch {
		return [];
	}
}

function saveCache(did: string, uris: string[]) {
	try {
		if (uris.length) localStorage.setItem(operatorHiddenEmojiCacheKey(did), JSON.stringify(uris));
		else localStorage.removeItem(operatorHiddenEmojiCacheKey(did));
	} catch {
		// 保存できない端末では、照会が届くまでの間だけ控えが効かない。
	}
}

class OperatorHiddenEmojis {
	uris = $state<string[]>([]);
	#did: string | undefined;
	/** 照会中または照会済みの URI。同じ画面を開き直すたびに問い合わせない。 */
	#checked = new Set<string>();

	#ensureAccount(): string | undefined {
		const did = get(session)?.did;
		if (did !== this.#did) {
			this.#did = did;
			this.#checked = new Set();
			this.uris = did ? loadCache(did) : [];
		}
		return did;
	}

	/** 表示の判定（$derived の中）からも呼ぶので、状態は書き換えない。 */
	has(uri: string): boolean {
		// 照会の結果が届いたら判定し直せるよう、先に状態を読んで依存に入れる。
		const current = this.uris;
		const did = get(session)?.did;
		if (!did) return false;
		return (did === this.#did ? current : loadCache(did)).includes(uri);
	}

	/**
	 * 渡した URI の今の状態を確かめる。失敗した分は控えのままにし、次の呼び出しで問い直す。
	 * force を付けると照会済みでも問い直す。
	 */
	async refresh(uris: readonly string[], { force = false } = {}) {
		const did = this.#ensureAccount();
		if (!did) return;
		const pending = [...new Set(uris)].filter((uri) => force || !this.#checked.has(uri));
		if (!pending.length) return;
		for (const uri of pending) this.#checked.add(uri);
		for (let i = 0; i < pending.length; i += QUERY_CHUNK) {
			const chunk = pending.slice(i, i + QUERY_CHUNK);
			try {
				const { uris: hidden } = await getOperatorHiddenEmojis(chunk);
				if (this.#did !== did) return;
				const asked = new Set(chunk);
				this.uris = [...this.uris.filter((uri) => !asked.has(uri)), ...hidden];
				saveCache(did, this.uris);
			} catch {
				for (const uri of chunk) this.#checked.delete(uri);
			}
		}
	}

	clear() {
		this.#did = undefined;
		this.#checked = new Set();
		this.uris = [];
	}
}

export const operatorHiddenEmojis = new OperatorHiddenEmojis();
