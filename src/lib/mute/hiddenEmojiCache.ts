/**
 * 通報して非表示にした絵文字のURIの端末の控え（MOD-06）。ミュート一覧が届く前の表示と、
 * 取得に失敗したときに使う。真実源はミュート一覧で、届いたら置き換える。
 */
export const hiddenEmojiCacheKey = (did: string) => `nagi:hidden-emojis:v1:${did}`;

export function loadHiddenEmojiCache(did: string): string[] {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(hiddenEmojiCacheKey(did)) ?? '[]');
		return Array.isArray(parsed) ? parsed.filter((uri) => typeof uri === 'string') : [];
	} catch {
		return [];
	}
}

export function saveHiddenEmojiCache(did: string, uris: string[]) {
	try {
		if (uris.length) localStorage.setItem(hiddenEmojiCacheKey(did), JSON.stringify(uris));
		else localStorage.removeItem(hiddenEmojiCacheKey(did));
	} catch {
		// 保存できない端末では、一覧が届くまでの間だけ控えが効かない。
	}
}
