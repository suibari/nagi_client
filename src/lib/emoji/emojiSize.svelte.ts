// EMOJI-08。端末ごとの設定なので localStorage だけに置き、アカウント同期しない。
export type EmojiSize = 'small' | 'medium' | 'large';

export const EMOJI_SIZE_STORAGE_KEY = 'nagi-emoji-size';
export const DEFAULT_EMOJI_SIZE: EmojiSize = 'small';

/**
 * 選ぶUIの倍率。components.css の `:root[data-emoji-size]` の --emoji-pick-scale と
 * 同じ値にする（JS 側の列数・幅・高さの見積もりに使う）。
 */
export const EMOJI_PICK_SCALE: Record<EmojiSize, number> = {
	small: 1,
	medium: 1.44,
	large: 2,
};

export function isEmojiSize(value: unknown): value is EmojiSize {
	return value === 'small' || value === 'medium' || value === 'large';
}

export function readEmojiSize(): EmojiSize {
	if (typeof window === 'undefined') return DEFAULT_EMOJI_SIZE;
	try {
		const stored = window.localStorage.getItem(EMOJI_SIZE_STORAGE_KEY);
		return isEmojiSize(stored) ? stored : DEFAULT_EMOJI_SIZE;
	} catch {
		return DEFAULT_EMOJI_SIZE;
	}
}

/** 小は属性を付けない。小の寸法を既存の CSS 規則だけで描くため（theme-init.js と同じ扱い）。 */
export function applyEmojiSize(size: EmojiSize): void {
	if (typeof document === 'undefined') return;
	if (size === DEFAULT_EMOJI_SIZE) document.documentElement.removeAttribute('data-emoji-size');
	else document.documentElement.setAttribute('data-emoji-size', size);
}

class EmojiSizeState {
	value = $state<EmojiSize>(readEmojiSize());
	readonly pickScale = $derived(EMOJI_PICK_SCALE[this.value]);

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('storage', (event) => {
			if (event.key !== EMOJI_SIZE_STORAGE_KEY) return;
			this.value = readEmojiSize();
			applyEmojiSize(this.value);
		});
	}

	set(size: EmojiSize) {
		this.value = size;
		try {
			window.localStorage.setItem(EMOJI_SIZE_STORAGE_KEY, size);
		} catch {
			// 保存できない環境でも、このページの間は選んだ大きさで表示する。
		}
		applyEmojiSize(size);
	}
}

export const emojiSize = new EmojiSizeState();
