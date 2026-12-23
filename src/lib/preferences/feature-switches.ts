import { derived, get, writable, type Readable } from 'svelte/store';
import type { FeatureSwitches, NagiFeatureSwitch, PreferencesView } from '$lib/api/types';

/**
 * 本人が止めた機能（API-44）。正本は AppView で、端末には保存しない。
 * 読めていない機能・応答に無い機能は「使う」とみなす（UI-28）。
 */
const switches = writable<Partial<FeatureSwitches>>({});
/**
 * 起動時の設定の取得を終えた DID（成否は問わない）。直接開いたページが、止めているかを
 * 確かめる前に中身を読み始めないために使う（DIARY-13）。
 */
const settled = writable<string | undefined>(undefined);
export const featureSwitchesSettledFor: Readable<string | undefined> = {
	subscribe: settled.subscribe,
};
export function markFeatureSwitchesSettled(did: string) {
	settled.set(did);
}

/** 設定の応答から取り込む。応答に featureSwitches が無ければ何も変えない（旧 AppView・取得前）。 */
export function adoptFeatureSwitches(view: Pick<PreferencesView, 'featureSwitches'> | undefined) {
	const next = view?.featureSwitches;
	if (!next || typeof next !== 'object') return;
	const known: Partial<FeatureSwitches> = {};
	for (const [name, value] of Object.entries(next)) {
		// 知らない機能の名前と真偽値でない値は無視する（API-44）。
		if (typeof value === 'boolean') known[name as NagiFeatureSwitch] = value;
	}
	switches.set(known);
}

/** サインアウト・アカウントの切り替えで既定（すべて使う）へ戻す。 */
export function resetFeatureSwitches() {
	switches.set({});
	settled.set(undefined);
}

/** 同期を始めるときに呼ぶ。同じ DID の再試行では、確かめ終えた値を保つ。 */
export function scopeFeatureSwitches(did: string) {
	if (get(settled) !== did) resetFeatureSwitches();
}

export const isFeatureEnabled = (values: Partial<FeatureSwitches>, feature: NagiFeatureSwitch) =>
	values[feature] !== false;

/** その機能を使っているか。止めているかを読めていないあいだは true。 */
export const featureEnabled = (feature: NagiFeatureSwitch): Readable<boolean> =>
	derived(switches, (values) => isFeatureEnabled(values, feature));

/** 止めた機能の一覧を見たいとき（ナビの絞り込み）。 */
export const featureSwitches: Readable<Partial<FeatureSwitches>> = {
	subscribe: switches.subscribe,
};

export const currentFeatureEnabled = (feature: NagiFeatureSwitch) =>
	isFeatureEnabled(get(switches), feature);

/** 止めた機能の項目を外す。feature の無い項目はそのまま残す（UI-28）。 */
export function withoutPausedFeatures<T extends object>(
	items: readonly T[],
	values: Partial<FeatureSwitches>,
): T[] {
	return items.filter((item) => {
		const feature = (item as { feature?: NagiFeatureSwitch }).feature;
		return !feature || isFeatureEnabled(values, feature);
	});
}

/** 知らせの件数を、機能を止めているあいだ 0 にする。 */
export const gateByFeature = (
	feature: NagiFeatureSwitch,
	unread: Readable<number>,
): Readable<number> =>
	derived([featureEnabled(feature), unread], ([enabled, count]) => (enabled ? count : 0));
