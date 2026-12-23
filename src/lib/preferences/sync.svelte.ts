import { clearChronicleReadState } from '$lib/chronicle/notice';
import { announcementsClosedKey } from '$lib/announcements/closed-storage';
import { hiddenEmojiCacheKey } from '$lib/mute/hiddenEmojiCache';
import { operatorHiddenEmojiCacheKey } from '$lib/emoji/operatorHidden.svelte';
import {
	chronicleStorageKey,
	chronicleRevisionsKey,
	chronicleYearsKey,
} from '$lib/chronicle/read-state';
import { get } from 'svelte/store';
import { applyAgeAssurance, clearAgeAssurance } from '$lib/moderation/age.svelte';
import {
	adoptModerationPreferences,
	loadStoredModerationPreferences,
	moderationPreferencesStorageKey,
	setModerationPreferencesScope,
	subscribeModerationPreferencesChanged,
} from '$lib/moderation/preferences.svelte';
import type { EmojiFavorite, PreferencesView } from '$lib/api/types';
import type { ReactionChoice } from '$lib/emoji/reactionUsage';
import {
	adoptFavorites,
	favoritesStorageKey,
	loadStoredFavorites,
	saveFavorites,
	setFavoritesScope,
	unionFavorites,
} from '$lib/emoji/favorites';
import {
	adoptFeedTabs,
	feedTabs,
	feedTabsStorageKey,
	loadStoredFeedTabs,
	setFeedTabsScope,
} from '$lib/feed-tabs/feed-tabs.svelte';
import { NEW_USER_FEED_TABS } from '$lib/feed-tabs/types';
import { homeListGuideStorageKey } from '$lib/private-list/guide.svelte';
import { newsStorageKey } from '$lib/news/unread.svelte';
import {
	adoptTagFavorites,
	loadStoredTagFavorites,
	recentTagsStorageKey,
	setTagFavoritesScope,
	tagFavoritesStorageKey,
} from '$lib/tag-favorites/tag-favorites.svelte';
import { session } from '$lib/oauth/session.svelte';
import {
	adoptLanguagePreferences,
	hasLegacyLanguagePreferences,
	languagePreferencesSnapshot,
	languagePreferencesStorageKey,
	loadStoredLanguagePreferences,
	setLanguagePreferencesScope,
	subscribeLanguagePreferencesChanged,
	type LanguagePreference,
} from '$lib/i18n/languagePreferences.svelte';
import type { TranslationProvider } from '$lib/i18n/translationProviders';
import { clearFeedReadState } from '$lib/feed/unread.svelte';
import { clearSections, reconcileSections, sectionWatermark } from '$lib/unread/sections.svelte';
import { preferences } from './preferences.svelte';
import {
	adoptFeatureSwitches,
	markFeatureSwitchesSettled,
	resetFeatureSwitches,
	scopeFeatureSwitches,
} from './feature-switches';

/**
 * サーバーの設定をこの端末へ、この端末の設定をサーバーへ流し込む層。
 * トランスポート（`./preferences.svelte`）とストレージ（favorites / watermark）の
 * あいだに置くことで、どちらからも逆向きの import を作らずに済む。
 */
const FIRST_SYNC_PREFIX = 'nagi:emoji-favorites-synced';

const firstSyncKey = (did: string) => `${FIRST_SYNC_PREFIX}.${encodeURIComponent(did)}`;

function hasSyncedBefore(did: string): boolean {
	try {
		return localStorage.getItem(firstSyncKey(did)) === '1';
	} catch {
		// ストレージが使えない端末では毎回「初回」＝和集合になる。
		// 黙って失うより、1回多く足す方を選ぶ。
		return false;
	}
}

function markSynced(did: string) {
	try {
		localStorage.setItem(firstSyncKey(did), '1');
	} catch {
		// 記録できなくても同期自体は成立する。
	}
}

/**
 * お気に入りの突き合わせ。
 * - 初回（この端末×このアカウントで初めて）は和集合。単純な後勝ちにすると、サーバーが
 *   空の状態で端末Aと端末Bが別々の一覧を持っていたとき、後から同期した側が消える。
 * - 2回目以降は updatedAt による後勝ち。
 */
function applyFavorites(did: string, view: PreferencesView) {
	const local = loadStoredFavorites(did);
	const remote = view.emojiFavorites as ReactionChoice[];
	const remoteUpdatedAt = view.emojiFavoritesUpdatedAt;

	if (!hasSyncedBefore(did)) {
		const merged = unionFavorites(remote, local?.choices ?? []);
		markSynced(did);
		if (merged.length === remote.length) {
			// 和集合が増えていない＝サーバーと同じ。updatedAt を無駄に進めない。
			if (remoteUpdatedAt) adoptFavorites(did, remote, remoteUpdatedAt);
			return;
		}
		saveFavorites(merged);
		return;
	}

	// ISO 8601(UTC) 同士なので文字列比較がそのまま時刻順になる。
	const localUpdatedAt = local?.updatedAt ?? '';
	if (remoteUpdatedAt && remoteUpdatedAt > localUpdatedAt) {
		adoptFavorites(did, remote, remoteUpdatedAt);
		return;
	}
	// ローカルの方が本当に新しいときだけ押し上げる。同着で saveFavorites を呼ぶと
	// サインインのたびに updatedAt だけが進み、この端末が常に後勝ちしてしまう。
	if (local && localUpdatedAt > (remoteUpdatedAt ?? ''))
		preferences.pushFavorites(local.choices as EmojiFavorite[], localUpdatedAt);
}

/**
 * フィードのタブ構成の突き合わせ。お気に入りと違い**和集合はしない** — 順序のある
 * 1本の設定で、和集合すると同じタブが2枚並ぶ。純粋に updatedAt の後勝ち。
 * どちらにも記録が無ければ何もしない（既定タブのまま。勝手に保存すると、将来
 * 既定を変えてもこの人には反映されなくなる）。
 */
function applyFeedTabs(did: string, view: PreferencesView) {
	const local = loadStoredFeedTabs(did);
	const remoteUpdatedAt = view.feedTabsUpdatedAt;
	const localUpdatedAt = local?.updatedAt ?? '';
	// ISO 8601(UTC) 同士なので文字列比較がそのまま時刻順になる。
	if (remoteUpdatedAt && remoteUpdatedAt > localUpdatedAt) {
		adoptFeedTabs(did, view.feedTabs, remoteUpdatedAt);
		feedTabs.adopt(view.feedTabs);
		return;
	}
	if (local && localUpdatedAt > (remoteUpdatedAt ?? ''))
		preferences.pushFeedTabs(local.tabs, localUpdatedAt);
}

let newUserDid: string | undefined;

/**
 * 新しく始めた人のタブを保存する（FEED-01）。プロフィールを新規作成した直後に呼ぶ。
 * サーバーに保存済みのタブを上書きしないよう、同期が済むまで書かない。
 */
export function startNewUserFeedTabs(did: string) {
	newUserDid = did;
	void syncing.then(() => {
		if (preferences.synced) applyNewUserFeedTabs(did);
	});
}

function applyNewUserFeedTabs(did: string) {
	if (newUserDid !== did || get(session)?.did !== did) return;
	newUserDid = undefined;
	if (!feedTabs.configured) feedTabs.replace(NEW_USER_FEED_TABS);
}

/**
 * お気に入りタグの突き合わせ。updatedAt の後勝ち。
 * サーバーが持っていない（旧 AppView、または未同期）なら、この端末の値を押し上げる。
 * 新設の項目で、同期前から端末に溜まった一覧は無いので、絵文字のような初回の和集合は要らない。
 */
function applyTagFavorites(did: string, view: PreferencesView) {
	const local = loadStoredTagFavorites(did);
	const remoteUpdatedAt = view.tagFavoritesUpdatedAt;
	const localUpdatedAt = local?.updatedAt ?? '';
	// ISO 8601(UTC) 同士なので文字列比較がそのまま時刻順になる。
	if (remoteUpdatedAt && remoteUpdatedAt > localUpdatedAt) {
		adoptTagFavorites(did, view.tagFavorites ?? [], remoteUpdatedAt);
		return;
	}
	if (local && localUpdatedAt > (remoteUpdatedAt ?? ''))
		preferences.pushTagFavorites(local.tags, localUpdatedAt);
}

function applyLanguagePreferences(did: string, view: PreferencesView) {
	const local = loadStoredLanguagePreferences(did);
	const remoteAt = view.languagePreferencesUpdatedAt;
	if (view.languagePreferences && remoteAt && remoteAt >= (local?.updatedAt ?? '')) {
		adoptLanguagePreferences(
			did,
			view.languagePreferences as {
				post: LanguagePreference;
				translation: LanguagePreference;
				provider: TranslationProvider;
				autoTranslate: boolean;
			},
			remoteAt,
		);
		return;
	}
	if (local && local.updatedAt > (remoteAt ?? '')) {
		preferences.pushLanguagePreferences(local, local.updatedAt);
		return;
	}
	// AppView未設定の最初の1回だけ、従来の4キーを一組にして移行する。
	if (!remoteAt && hasLegacyLanguagePreferences()) {
		const value = languagePreferencesSnapshot();
		adoptLanguagePreferences(did, value, value.updatedAt);
		preferences.pushLanguagePreferences(value, value.updatedAt);
	}
}

/** 3ラベルの表示方法は一組の設定として、updatedAt が新しい側を採用する。 */
function applyModerationPreferences(did: string, view: PreferencesView) {
	const local = loadStoredModerationPreferences(did);
	const remote = view.moderationPreferences;
	const remoteAt = view.moderationPreferencesUpdatedAt;
	if (remote && remoteAt && remoteAt >= (local?.updatedAt ?? '')) {
		adoptModerationPreferences(did, remote, remoteAt);
		return;
	}
	if (local && local.updatedAt > (remoteAt ?? ''))
		preferences.pushModerationPreferences(local, local.updatedAt);
}

let syncing: Promise<void> = Promise.resolve();
let syncedDid: string | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryAttempt = 0;
let retryDid: string | undefined;
let syncGeneration = 0;

function cancelRetry() {
	if (retryTimer) clearTimeout(retryTimer);
	retryTimer = undefined;
}

/** 自動再試行待ちでも、その場で取り直せる。 */
export function retryPreferences(): Promise<void> {
	const did = get(session)?.did;
	if (!did || preferences.loading) return syncing;
	cancelRetry();
	syncedDid = undefined;
	return syncPreferences(did);
}

/** 同期の完了を待ちたい処理（お気に入りパレットの事前解決など）から使う。 */
export const preferencesReady = () => syncing;

/**
 * サインイン状態が変わるたびに呼ぶ。同じDIDの重複起動を抑え、一時失敗は再試行する。
 * 失敗しても投げない（同期はあくまで付加機能で、無くても全機能が動く）。
 */
export function syncPreferences(did: string | undefined): Promise<void> {
	if (!did) {
		syncGeneration++;
		cancelRetry();
		retryAttempt = 0;
		syncedDid = undefined;
		setFavoritesScope(undefined);
		setFeedTabsScope(undefined);
		setTagFavoritesScope(undefined);
		setLanguagePreferencesScope(undefined);
		setModerationPreferencesScope(undefined);
		preferences.clear();
		clearAgeAssurance();
		resetFeatureSwitches();
		syncing = Promise.resolve();
		return syncing;
	}
	if (syncedDid === did) return syncing;
	if (retryDid !== did) retryAttempt = 0;
	retryDid = did;
	const generation = ++syncGeneration;
	cancelRetry();
	syncedDid = did;
	setFavoritesScope(did);
	// タブ構成はサーバー同期の成否に関わらずアカウント単位。load を待たずに切り替える
	// （待つと、同期できない端末で guest のタブを見せたまま guest のキーへ書いてしまう）。
	setFeedTabsScope(did);
	setTagFavoritesScope(did);
	setLanguagePreferencesScope(did);
	setModerationPreferencesScope(did);
	// 前のアカウントの止めた機能を引き継がない。読めるまではすべて使う（UI-27）。
	scopeFeatureSwitches(did);
	syncing = (async () => {
		const view = await preferences.load();
		if (generation !== syncGeneration || get(session)?.did !== did || syncedDid !== did) return;
		// 読めなかったときも「確かめ終えた」とする。読めないあいだは止めない（UI-27）。
		if (view) adoptFeatureSwitches(view);
		markFeatureSwitchesSettled(did);
		if (!view) {
			if (preferences.retryable) {
				// 継続障害時は最大60秒間隔。429を即時に叩き直さない。
				const delay = [5_000, 15_000, 60_000][Math.min(retryAttempt++, 2)];
				retryTimer = setTimeout(() => {
					retryTimer = undefined;
					if (generation !== syncGeneration || get(session)?.did !== did || syncedDid !== did)
						return;
					syncedDid = undefined;
					void syncPreferences(did);
				}, delay);
			}
			return;
		}
		retryAttempt = 0;
		// ニュースだけはサインイン前（guest スコープ）に作られていることがある。
		// アカウント側のキーへ差し替えてから突き合わせる。
		sectionWatermark('news', newsStorageKey(did), did);
		reconcileSections(did);
		applyFavorites(did, view);
		applyFeedTabs(did, view);
		applyNewUserFeedTabs(did);
		applyTagFavorites(did, view);
		applyLanguagePreferences(did, view);
		applyModerationPreferences(did, view);
		applyAgeAssurance(view.ageAssurance);
		preferences.cacheVersion++;
	})();
	return syncing;
}

/**
 * 廃止した my Nagi の既読位置キー。もう読み書きしないが、使っていた端末には残っているので
 * 全データ削除ではこれも消す。
 */
const MY_NAGI_SECTIONS = ['bot', 'community', 'list', 'channels'];
const myNagiStorageKey = (section: string, viewerDid?: string) =>
	`nagi.my-nagi-read-state.v1.${section}.${encodeURIComponent(viewerDid ?? 'guest')}`;
/**
 * DID スコープへ移行する前に使っていたキー。移行前から使っている端末には
 * まだ残っているので、全データ削除ではこれらも消す。
 */
const PRE_SCOPE_KEYS = [
	'nagi.news-read-state.v1',
	'nagi.my-nagi-read-state.v1.bot.public',
	// 廃止したチャンネルタブの表示名キャッシュ。
	'nagi.feed-tabs.labels.v1',
];

/**
 * 同期していた設定の端末側キャッシュを消す。全データ削除で AppView の行を消しても、
 * ここを消さないと既読位置とお気に入りがこの端末に残り続ける。
 * サインアウト前のスコープ（DID）と、旧キー・guest スコープの両方を対象にする。
 */
export function clearLocalPreferenceCache(did: string) {
	syncGeneration++;
	cancelRetry();
	clearChronicleReadState(did);
	const keys = [
		chronicleStorageKey(did),
		chronicleRevisionsKey(did),
		chronicleYearsKey(did),
		favoritesStorageKey(),
		favoritesStorageKey(did),
		firstSyncKey(did),
		feedTabsStorageKey(),
		feedTabsStorageKey(did),
		homeListGuideStorageKey(did),
		announcementsClosedKey(),
		announcementsClosedKey(did),
		tagFavoritesStorageKey(),
		tagFavoritesStorageKey(did),
		recentTagsStorageKey(),
		recentTagsStorageKey(did),
		languagePreferencesStorageKey(did),
		moderationPreferencesStorageKey(did),
		hiddenEmojiCacheKey(did),
		operatorHiddenEmojiCacheKey(did),
		newsStorageKey(),
		newsStorageKey(did),
		...MY_NAGI_SECTIONS.flatMap((section) => [
			myNagiStorageKey(section),
			myNagiStorageKey(section, did),
		]),
		...PRE_SCOPE_KEYS,
	];
	for (const key of keys) {
		try {
			localStorage.removeItem(key);
		} catch {
			// 消せない端末でもアカウント削除自体は完了している。
		}
	}
	clearSections();
	clearFeedReadState(did);
	setFavoritesScope(undefined);
	setFeedTabsScope(undefined);
	setTagFavoritesScope(undefined);
	setLanguagePreferencesScope(undefined);
	setModerationPreferencesScope(undefined);
	syncedDid = undefined;
}

// 送信結果（マージ後の確定値）でローカルを整える。押し返さないと、端末ごとに違う値を
// 持ったまま「同期したつもり」になる。
preferences.subscribeMerged((view, sent) => {
	const did = get(session)?.did;
	if (!did) return;
	applyAgeAssurance(view.ageAssurance);
	// サーバーが確定した値なので、送った項目に関わらず取り込む（別の端末で変えた分も揃う）。
	adoptFeatureSwitches(view);
	reconcileSections(did);
	// 送っていない項目を応答で上書きすると、デバウンス待ちの編集を巻き戻して
	// しまう。自分が送った回の結果だけ取り込む。
	if (sent.favorites && view.emojiFavoritesUpdatedAt)
		adoptFavorites(did, view.emojiFavorites as ReactionChoice[], view.emojiFavoritesUpdatedAt);
	if (sent.feedTabs && view.feedTabsUpdatedAt) {
		adoptFeedTabs(did, view.feedTabs, view.feedTabsUpdatedAt);
		feedTabs.adopt(view.feedTabs);
	}
	if (sent.tagFavorites && view.tagFavoritesUpdatedAt)
		adoptTagFavorites(did, view.tagFavorites ?? [], view.tagFavoritesUpdatedAt);
	if (sent.language && view.languagePreferences && view.languagePreferencesUpdatedAt)
		adoptLanguagePreferences(
			did,
			view.languagePreferences as {
				post: LanguagePreference;
				translation: LanguagePreference;
				provider: TranslationProvider;
				autoTranslate: boolean;
			},
			view.languagePreferencesUpdatedAt,
		);
	if (sent.moderation && view.moderationPreferences && view.moderationPreferencesUpdatedAt)
		adoptModerationPreferences(
			did,
			view.moderationPreferences,
			view.moderationPreferencesUpdatedAt,
		);
});

subscribeLanguagePreferencesChanged((value) =>
	preferences.pushLanguagePreferences(value, value.updatedAt),
);
subscribeModerationPreferencesChanged((value) =>
	preferences.pushModerationPreferences(value, value.updatedAt),
);
