import { getBotSprite } from '$lib/api/appview';
import type { BotSpriteView } from '$lib/api/types';
import { startVisiblePolling } from '$lib/polling';
import { jstHour } from './sky';

/** UI-14 / UI-17: 右サイドバーの枠とフィードの帯が共有する「いまのbotたん」の取得結果。 */

const POLL_MS = 5 * 60_000;

class BotNowStore {
	sprite = $state<BotSpriteView>();
	/** 最初の取得が終わったか。終わって絵が無ければ枠も帯も出さない。 */
	settled = $state(false);
	/** 空の時刻。太陽と月が少しずつ動くよう1分ごとに進める。 */
	hour = $state(jstHour());

	#watchers = new Set<MediaQueryList>();
	#inflight: Promise<void> | undefined;
	#stop: (() => void) | undefined;

	#visible() {
		for (const query of this.#watchers) if (query.matches) return true;
		return false;
	}

	load(): Promise<void> {
		if (!this.#visible()) return Promise.resolve();
		this.#inflight ??= (async () => {
			try {
				const result = await getBotSprite();
				this.sprite = result.sprite ?? undefined;
			} catch {
				// 取り直しの失敗では表示中の絵を残す。最初の失敗なら sprite が無いので出さない。
			} finally {
				this.settled = true;
				this.#inflight = undefined;
			}
		})();
		return this.#inflight;
	}

	/**
	 * 表示する側が、自分が見える幅を登録する。見えている表示が1つでもある間だけ取得する。
	 * 戻り値は解除関数で、onMount の cleanup にそのまま返す。
	 */
	watch(media: string, onChange: (visible: boolean) => void): () => void {
		const query = matchMedia(media);
		const handle = () => {
			onChange(query.matches);
			if (query.matches && !this.settled) void this.load();
		};
		query.addEventListener('change', handle);
		this.#watchers.add(query);
		if (this.#watchers.size === 1) this.#start();
		handle();
		return () => {
			query.removeEventListener('change', handle);
			this.#watchers.delete(query);
			if (this.#watchers.size === 0) {
				this.#stop?.();
				this.#stop = undefined;
			}
		};
	}

	#start() {
		const stopPolling = startVisiblePolling(() => void this.load(), POLL_MS, { onReturn: true });
		const clock = setInterval(() => (this.hour = jstHour()), 60_000);
		this.hour = jstHour();
		this.#stop = () => {
			stopPolling();
			clearInterval(clock);
		};
	}
}

export const botNow = new BotNowStore();
