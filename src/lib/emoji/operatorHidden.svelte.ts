import { getOperatorHiddenEmojis } from '$lib/api/appview';
import { muteSession, type MuteSession } from '$lib/mute/session-scope';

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
	#uris = $state<string[]>([]);
	#owner: MuteSession | null = null;
	#request = 0;
	/** 照会中または照会済みの URI。同じ画面を開き直すたびに問い合わせない。 */
	#checked = new Map<string, number>();

	constructor() {
		muteSession.subscribe((owner) => {
			this.#owner = owner;
			this.#checked.clear();
			this.#uris = owner ? loadCache(owner.did) : [];
		});
	}

	/** 表示の判定（$derived の中）からも呼ぶので、状態は書き換えない。 */
	has(uri: string): boolean {
		return this.#uris.includes(uri);
	}

	/**
	 * 渡した URI の今の状態を確かめる。失敗した分は控えのままにし、次の呼び出しで問い直す。
	 * force を付けると照会済みでも問い直す。
	 */
	async refresh(uris: readonly string[], { force = false } = {}) {
		const owner = this.#owner;
		if (!owner) return;
		const pending = [...new Set(uris)].filter((uri) => force || !this.#checked.has(uri));
		if (!pending.length) return;
		const request = ++this.#request;
		for (const uri of pending) this.#checked.set(uri, request);
		for (let i = 0; i < pending.length; i += QUERY_CHUNK) {
			const chunk = pending
				.slice(i, i + QUERY_CHUNK)
				.filter((uri) => this.#checked.get(uri) === request);
			if (!chunk.length) continue;
			try {
				const { uris: hidden } = await getOperatorHiddenEmojis(chunk);
				if (owner !== this.#owner) return;
				const current = new Set(chunk.filter((uri) => this.#checked.get(uri) === request));
				if (!current.size) continue;
				this.#uris = [
					...this.#uris.filter((uri) => !current.has(uri)),
					...hidden.filter((uri) => current.has(uri)),
				];
				saveCache(owner.did, this.#uris);
			} catch {
				if (owner !== this.#owner) return;
				for (const uri of chunk) {
					if (this.#checked.get(uri) === request) this.#checked.delete(uri);
				}
			}
		}
	}
}

export const operatorHiddenEmojis = new OperatorHiddenEmojis();
