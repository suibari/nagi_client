import { getPreferences } from '$lib/api/appview';
import type { OAuthSession } from '$lib/oauth/session.svelte';
import { preferencesViewCache } from './view-cache';

/**
 * 起動時に動く処理（設定の同期、年表・アドカレ・季節イベントの未読）が使う読み取り（PREF-09）。
 * 最新の値が要る設定画面や保存の前後では getPreferences を直接呼ぶ。
 */
export const getSharedPreferences = (current: OAuthSession) =>
	preferencesViewCache.read(current, () => getPreferences(current));
