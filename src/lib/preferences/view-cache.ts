import type { PreferencesView } from '$lib/api/types';

/** 起動時の読み取りで使い回す長さ（PREF-09）。 */
export const PREFERENCES_REUSE_MS = 60_000;

type Entry = {
	/** 使っている応答の順序。古い取得が、後の保存の応答を上書きしないために比べる。 */
	order: number;
	view?: PreferencesView;
	at: number;
	inflight?: Promise<PreferencesView>;
};

/**
 * サーバーの設定の、直近の応答。セッションごとに持つので、アカウントを替えると使われない。
 * 通信はしない。読み書きする側（$lib/api/appview）が応答を渡す。
 */
export class PreferencesViewCache {
	#entries = new WeakMap<object, Entry>();
	#order = 0;

	#entry(session: object): Entry {
		let entry = this.#entries.get(session);
		if (!entry) this.#entries.set(session, (entry = { order: 0, at: 0 }));
		return entry;
	}

	/** 取得を始めた順序。応答が来たら remember に渡す。 */
	begin(): number {
		return ++this.#order;
	}

	remember(session: object, order: number, view: PreferencesView) {
		const entry = this.#entry(session);
		if (order < entry.order) return;
		entry.order = order;
		entry.view = view;
		entry.at = Date.now();
	}

	/** 保存の前後で呼ぶ。進行中の取得も、保存前の値かもしれないので使わない。 */
	invalidate(session: object) {
		this.#entries.set(session, { order: ++this.#order, at: 0 });
	}

	/** 直近の応答か進行中の取得を使い、無ければ fetch で取る。失敗は残さない。 */
	read(session: object, fetch: () => Promise<PreferencesView>): Promise<PreferencesView> {
		const entry = this.#entry(session);
		if (entry.view && Date.now() - entry.at < PREFERENCES_REUSE_MS)
			return Promise.resolve(entry.view);
		if (entry.inflight) return entry.inflight;
		const inflight = fetch().finally(() => {
			if (entry.inflight === inflight) entry.inflight = undefined;
		});
		entry.inflight = inflight;
		return inflight;
	}
}

export const preferencesViewCache = new PreferencesViewCache();
