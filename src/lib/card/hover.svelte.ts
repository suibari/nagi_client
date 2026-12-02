import { cachedCard, loadCard } from './cache.svelte';
import type { BusinessCardData } from './data';

/** 通り過ぎるだけのカーソルで取得を走らせないための待ち時間。 */
const OPEN_DELAY_MS = 150;
/** 起点からカード本体へマウスを移す間、閉じないでおく猶予。 */
const CLOSE_DELAY_MS = 200;

/**
 * ホバーで出す名刺の開閉。起点の要素は問わない（リンクでもボタンでもよい）。
 *
 * タッチ端末にはホバーが無く、代替として長押しなどを充てると本来のタップ操作を
 * 邪魔するので、(hover: hover) and (pointer: fine) のときだけ開く。
 */
export class HoverCard {
	card = $state<BusinessCardData>();
	anchor = $state<HTMLElement>();
	#openTimer: ReturnType<typeof setTimeout> | undefined;
	#closeTimer: ReturnType<typeof setTimeout> | undefined;
	#did: string | undefined;

	open(did: string, anchor: HTMLElement): void {
		if (!canHover()) return;
		clearTimeout(this.#closeTimer);
		clearTimeout(this.#openTimer);
		this.#did = did;
		// 取得済みなら待たずに出す。2回目以降のホバーで間が空くのは鬱陶しい。
		const hit = cachedCard(did);
		if (hit) {
			this.anchor = anchor;
			this.card = hit;
			return;
		}
		this.#openTimer = setTimeout(async () => {
			const card = await loadCard(did);
			// 待つ間に別の起点へ移っていたら、古い結果で上書きしない。
			if (this.#did !== did) return;
			this.anchor = anchor;
			this.card = card;
		}, OPEN_DELAY_MS);
	}

	/** カード本体にマウスが乗ったときに呼び、閉じるのを止める。 */
	keep = (): void => {
		clearTimeout(this.#closeTimer);
	};

	close = (): void => {
		clearTimeout(this.#openTimer);
		clearTimeout(this.#closeTimer);
		this.#did = undefined;
		this.#closeTimer = setTimeout(() => (this.card = undefined), CLOSE_DELAY_MS);
	};

	closeNow = (): void => {
		clearTimeout(this.#openTimer);
		clearTimeout(this.#closeTimer);
		this.#did = undefined;
		this.card = undefined;
	};

	destroy(): void {
		clearTimeout(this.#openTimer);
		clearTimeout(this.#closeTimer);
	}
}

function canHover(): boolean {
	return (
		typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches
	);
}
