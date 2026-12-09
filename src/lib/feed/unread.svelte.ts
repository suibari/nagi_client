import { createReadWatermark, type ReadWatermark } from '$lib/unread/watermark.svelte';
import { createFeedReadPoint, type FeedReadPoint } from './read-point.svelte';

// フィードは端末ローカルの既読基準だけを持つ。ナビにドットは出さない（グローバルTLは
// 常に更新されるのでドットが光り続けて煩わしい）ため unread ストアは購読しない。
// タブごと・アカウントごと（UNREAD-02）に読んだ位置は別なので、キーも分ける。

const PREFIX = 'nagi.feed-read-state.';
const scopeOf = (viewerDid?: string) => encodeURIComponent(viewerDid ?? 'guest');
const storageKey = (tab: string, viewerDid?: string, version = 'v2') =>
	`${PREFIX}${tab}.${version}.${scopeOf(viewerDid)}`;
/** アカウントで分ける前の、全アカウント共通のキー（`nagi.feed-read-state.<tab>.v1`）。 */
const isLegacyKey = (key: string) => key.startsWith(PREFIX) && key.endsWith('.v1');

function storageKeys(): string[] {
	if (typeof window === 'undefined') return [];
	try {
		return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
	} catch {
		return [];
	}
}

function removeKeys(keys: string[]) {
	for (const key of keys) {
		try {
			localStorage.removeItem(key);
		} catch {
			// 消せない端末でも、メモリ側の破棄は続ける。
		}
	}
}

let legacyDiscarded = false;
/** 共通の既読はどのアカウントの分か分からないので、引き継がずに捨てる。 */
function discardLegacy() {
	if (legacyDiscarded) return;
	legacyDiscarded = true;
	removeKeys(storageKeys().filter(isLegacyKey));
}

const registry = new Map<string, ReadWatermark | FeedReadPoint>();

/**
 * タブ（`home` / `global` / `recommended` / `hashtag.<tag>`）と閲覧者ごとのウォーターマーク。
 * 追加できるタブは数が決まらないので、使われたぶんだけ遅延で作る。
 * viewerDid が無い＝サインアウト中の閲覧は guest に閉じる。
 */
export function feedRead(tab: string, viewerDid?: string): ReadWatermark {
	discardLegacy();
	const key = storageKey(tab, viewerDid);
	const existing = registry.get(key);
	if (existing) return existing as ReadWatermark;
	const watermark = createReadWatermark(key);
	registry.set(key, watermark);
	return watermark;
}

/**
 * 最新の既読の1点で既読を持つタブ（FEED-13：ホーム・グローバル・タグ）。
 * 新しい形式が無ければ、同じアカウントの読んだ範囲（v3）か単一の既読位置（v2）を引き継ぐ。
 */
export function feedReadPoint(tab: string, viewerDid?: string): FeedReadPoint {
	discardLegacy();
	const key = storageKey(tab, viewerDid, 'v4');
	const existing = registry.get(key);
	if (existing) return existing as FeedReadPoint;
	const point = createFeedReadPoint(key, {
		ranges: storageKey(tab, viewerDid, 'v3'),
		point: storageKey(tab, viewerDid),
	});
	registry.set(key, point);
	return point;
}

/** 全データ削除：そのアカウントのフィード既読を消し、生きたインスタンスにも書き戻させない。 */
export function clearFeedReadState(did: string) {
	const suffixes = ['v2', 'v3', 'v4'].map((version) => `.${version}.${scopeOf(did)}`);
	const owned = (key: string) =>
		key.startsWith(PREFIX) && suffixes.some((suffix) => key.endsWith(suffix));
	for (const [key, watermark] of registry) {
		if (!owned(key)) continue;
		watermark.dispose();
		registry.delete(key);
	}
	removeKeys(storageKeys().filter((key) => owned(key) || isLegacyKey(key)));
}
