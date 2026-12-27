import { get } from 'svelte/store';
import { dev } from '$app/environment';
import { PUBLIC_APPVIEW_URL } from '$env/static/public';
import { env } from '$env/dynamic/public';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { privateStorage, type PrivateSpaceStatus } from '$lib/private-space/state.svelte';
import type { PrivateRecordWrite } from '$lib/private-space/records';
import { m } from '$lib/i18n/i18n.svelte';
import { preferencesViewCache } from '$lib/preferences/view-cache';
import { rateLimitWait, readRetryAfter, sleep } from './rate-limit';
import { rateLimitNotice } from './rate-limit-notice.svelte';
import type { PushDisableReason } from '$lib/notifications/push-disable-reason';
import type {
	ActorView,
	CardBoardView,
	CardCollectionView,
	DonateCardsResult,
	PutCardWantResult,
	TakeBoardCardResult,
	CardNewsFeed,
	BookmarkFolderView,
	BookmarkFoldersView,
	BookmarkStateView,
	BookmarksPage,
	DraftContent,
	DraftsView,
	DraftView,
	DiaryMoodView,
	DiaryPage,
	DrawCardResult,
	EmojiGenerationView,
	GuestCardDrawResult,
	EmojiCardView,
	EmojiExplanationText,
	EmojiCommentsView,
	EmojiExplanationHistoryView,
	EmojiExplanationView,
	EmojiGuideView,
	EmojiView,
	UnicodeEmojiView,
	LinkCardView,
	MuteSubjectType,
	MutesView,
	NotificationView,
	NewsPage,
	NewsSubmissionItem,
	NewsView,
	NewsSubmissionPreview,
	Page,
	ProfileFeedFilter,
	ProfileAppView,
	ProfilePage,
	ProfileReactionPage,
	RadioTrackResponse,
	HomeDigest,
	HomeDigestResponse,
	RadioHistoryResponse,
	PreferencesView,
	ReactionView,
	PrivateListView,
	BlueskyMoodImportView,
	PutPreferencesInput,
	SearchActorsResult,
	SearchTagsResult,
	ThreadView,
	TimelinePage,
	SincePage,
	ZenkatsuDeckView,
	ZenkatsuFeed,
	ChroniclePage,
	IndexableBlog,
	AdventCalendarView,
	AdventPresentView,
	GuestOmikujiView,
	OmikujiBoardView,
	OmikujiMineView,
	OmikujiMutedView,
	OmikujiUnavailableView,
	OmikujiView,
	WrappedView,
	ReactionSenderView,
	BotSpriteView,
} from './types';
const base = PUBLIC_APPVIEW_URL || 'http://localhost:3002';
// AppView へのアクセスはユーザ自身の PDS 経由でプロキシする（atproto-proxy ヘッダー）。
// 自前 getServiceAuth を廃止したことで、未更新セルフホスト PDS の aud params 検証
// （format:did で fragment を却下）を回避できる。scope チェックは proxy ヘッダーの
// fragment aud で granted scope と一致し、トークン発行は PDS 内部処理（aud は PDS の
// バージョンに応じ fragment/bare、サーバ serviceAuth.ts は両方受理）。
// 未ログイン閲覧と auth:'none' は AppView へ直接取得する（開発時だけ Vite 経由）。
const APPVIEW_PROXY = 'did:web:nagi-api.suibari.com#nagi_appview';
// 開発専用: PUBLIC_APPVIEW_DIRECT=true のとき、ログイン中でも PDS プロキシを介さず
// Vite の同一オリジンプロキシから local AppView へ転送する。viewerDid は
// x-viewer-did ヘッダーで渡し、appview 側の APPVIEW_DEV_TRUST_VIEWER=true で信用させる。
const APPVIEW_DIRECT = dev && env.PUBLIC_APPVIEW_DIRECT === 'true';
// 開発時は Vite の同一オリジンプロキシを使う。これにより本番用 CSP が生成済みでも、
// ブラウザからローカル AppView への通信と画像取得を拒否されない。
const browserBase = APPVIEW_DIRECT ? '' : base;
export type LinkMetadata = { uri: string; title: string; description?: string; image?: string };
export type TranslationBatchResult = {
	translations: Array<{ uri: string; text: string }>;
	failures: Array<{ uri: string; code: string }>;
};
const POST_PAGE_LIMIT = '10';

/** AppView が返したHTTPステータスとエラーコードを、呼び出し側で判定できる形で保持する。 */
export class ApiRequestError extends Error {
	constructor(
		public readonly status: number,
		public readonly code: string | undefined,
		message: string,
		/** エラー応答の本文。`error`・`message` 以外の項目を読むときに使う。 */
		public readonly body: Record<string, unknown> = {},
		/** 429で、送り直してよくなるまでの時間。ヘッダーにも本文にも無ければ undefined。 */
		public readonly retryAfterMs?: number,
		/** 利用者の PDS を経由した応答か。5xx が PDS と AppView のどちらのものか決めきれない（UI-24）。 */
		public readonly viaPds = false,
	) {
		super(message);
		this.name = 'ApiRequestError';
	}
}

/** 既存セッションの権限更新で回復できる認証・認可エラー。サービス未設定とは区別する。 */
export function isAuthorizationError(error: unknown): boolean {
	return (
		error instanceof Error &&
		'status' in error &&
		(error.status === 401 ||
			error.status === 403 ||
			(error.status === 400 && /scope|permission/i.test(error.message)))
	);
}

/**
 * AppView がまだ持たない API（XRPC の未実装）。新機能を「準備中」と示すのに使う。
 * AppView は未知のエンドポイントに 404 `not_found` を返す。actor_not_found など、
 * 実在する API の 404 は含めない。
 */
export function isNotImplementedError(error: unknown): boolean {
	return (
		error instanceof ApiRequestError &&
		(error.status === 501 ||
			error.code === 'MethodNotImplemented' ||
			(error.status === 404 && (error.code === 'not_found' || error.code === undefined)))
	);
}

// セッションがあり認証を要する呼び出しは PDS 経由プロキシ、それ以外は appview 直 fetch。
async function request(
	path: string,
	options: RequestInit,
	auth: 'none' | 'optional' | 'required',
	oauthSession?: OAuthSession,
): Promise<Response> {
	const current = auth === 'none' ? null : (oauthSession ?? get(session));
	if (auth === 'required' && !current) throw new Error('Authentication required');
	const headers = { ...(options.body ? { 'content-type': 'application/json' } : {}) };
	// ローカル開発: Vite の同一オリジンプロキシ経由。ログイン中は viewerDid を dev ヘッダーで渡す。
	if (APPVIEW_DIRECT) {
		return fetch(path, {
			...options,
			headers: { ...headers, ...(current ? { 'x-viewer-did': current.did } : {}) },
		});
	}
	if (current) {
		return current.fetchHandler(path, {
			...options,
			headers: { ...headers, 'atproto-proxy': APPVIEW_PROXY },
		});
	}
	return fetch(`${base}${path}`, { ...options, headers });
}
type CallHints = {
	/** 呼び出し側が429の待ちと再開を受け持つときに false。 */
	retryRateLimit?: boolean;
	/** 別枠で数える補助の取得（絵文字）。待っていても案内を出さない。 */
	quiet?: boolean;
};

/** 全体の枠を超えたときのコード。機能ごとの回数制限は、それぞれの説明をそのまま使う。 */
const GENERIC_RATE_LIMIT_CODES: readonly unknown[] = [
	undefined,
	'rate_limited',
	'RateLimitExceeded',
];

async function toRequestError(response: Response, viaPds: boolean): Promise<ApiRequestError> {
	const parsed: unknown = await response.json().catch(() => ({}));
	const body = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
	const code = typeof body.error === 'string' ? body.error : undefined;
	const message =
		response.status === 429 &&
		(GENERIC_RATE_LIMIT_CODES.includes(code) || typeof body.message !== 'string')
			? m.rateLimited()
			: typeof body.message === 'string'
				? body.message
				: `Request failed (${response.status})`;
	return new ApiRequestError(
		response.status,
		code,
		message,
		body,
		response.status === 429 ? readRetryAfter(response.headers, body) : undefined,
		viaPds,
	);
}

async function call<T>(
	_lxm: string,
	path: string,
	options: RequestInit = {},
	auth: 'none' | 'optional' | 'required' = 'optional',
	oauthSession?: OAuthSession,
	{ retryRateLimit = true, quiet = false }: CallHints = {},
): Promise<T> {
	const current = get(session);
	const viaPds = !APPVIEW_DIRECT && auth !== 'none' && Boolean(oauthSession ?? current);
	const response = await request(path, options, auth, oauthSession);
	if (response.ok) return response.json();
	const error = await toRequestError(response, viaPds);
	// 書き込みは、断られたのか処理されたのかを確かめられないので送り直さない（API-29）。
	const reading = (options.method ?? 'GET') === 'GET';
	const wait = retryRateLimit && reading ? rateLimitWait(error) : undefined;
	if (wait === undefined) throw error;
	const done = quiet ? undefined : rateLimitNotice.begin();
	try {
		await sleep(wait, options.signal);
	} finally {
		done?.();
	}
	// 待つ間にアカウントが替わったら、次の人の権限で読み直さない。
	if (auth !== 'none' && get(session) !== current) throw error;
	const retried = await request(path, options, auth, oauthSession);
	if (!retried.ok) throw await toRequestError(retried, viaPds);
	return retried.json();
}
/**
 * ログイン中は認証付き（PDS プロキシ経由 = viewerDid が AppView へ届く）で取得し、
 * 認証だけが拒否されたら公開取得へ落とす。permission-set を publish しても認可サーバの
 * キャッシュが最大24h残るため、これが無いと publish 直後に該当画面が丸ごと壊れる。
 * 公開コンテンツを返すエンドポイント専用（ミュート等のビューア依存部分が効かなくなるだけ）。
 */
async function withPublicFallback<T>(
	lxm: string,
	path: string,
	options: RequestInit = {},
): Promise<T> {
	try {
		return await call<T>(lxm, path, options);
	} catch (error) {
		if (get(session) && isAuthorizationError(error)) {
			return call<T>(lxm, path, options, 'none');
		}
		throw error;
	}
}
/** 位置（since）からの取得の引数。limit は通常のページと同じ枚数。 */
const sinceQuery = (since: string, trailing: number) =>
	`limit=${POST_PAGE_LIMIT}&since=${encodeURIComponent(since)}&trailing=${trailing}`;
export const getTimelineSince = (since: string, trailing: number) =>
	call<SincePage>(
		'com.suibari.nagi.getTimeline',
		`/xrpc/com.suibari.nagi.getTimeline?${sinceQuery(since, trailing)}`,
	);
export const getHomeTimelineSince = (since: string, trailing: number) =>
	call<SincePage>(
		'com.suibari.nagi.getHomeTimeline',
		`/xrpc/com.suibari.nagi.getHomeTimeline?${sinceQuery(since, trailing)}`,
		{},
		'required',
	);
export const searchPostsSince = (tag: string, since: string, trailing: number) =>
	withPublicFallback<SincePage>(
		'com.suibari.nagi.searchPosts',
		`/xrpc/com.suibari.nagi.searchPosts?tag=${encodeURIComponent(tag)}&${sinceQuery(since, trailing)}`,
	);
export const getTimeline = (cursor?: string) =>
	call<TimelinePage>(
		'com.suibari.nagi.getTimeline',
		`/xrpc/com.suibari.nagi.getTimeline?limit=${POST_PAGE_LIMIT}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
	);
export const getHomeTimeline = (cursor?: string) =>
	call<TimelinePage>(
		'com.suibari.nagi.getHomeTimeline',
		`/xrpc/com.suibari.nagi.getHomeTimeline?limit=${POST_PAGE_LIMIT}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
		{},
		'required',
	);
export const getAffirmation = (cursor?: string) =>
	call<TimelinePage>(
		'com.suibari.nagi.getAffirmation',
		`/xrpc/com.suibari.nagi.getAffirmation?limit=${POST_PAGE_LIMIT}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
	);
/** permission set の更新前のセッションでも読めるよう、認可だけが拒否されたら公開取得へ落とす。 */
export const getRecommended = (cursor?: string) =>
	withPublicFallback<TimelinePage>(
		'com.suibari.nagi.getRecommended',
		`/xrpc/com.suibari.nagi.getRecommended?limit=${POST_PAGE_LIMIT}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
	);
export const getDrafts = (oauthSession?: OAuthSession) =>
	call<DraftsView>(
		'com.suibari.nagi.getDrafts',
		'/xrpc/com.suibari.nagi.getDrafts',
		{},
		'required',
		oauthSession,
	);
export const getDraft = (id: string, oauthSession?: OAuthSession) =>
	call<DraftView>(
		'com.suibari.nagi.getDraft',
		`/xrpc/com.suibari.nagi.getDraft?id=${encodeURIComponent(id)}`,
		{},
		'required',
		oauthSession,
	);
export const appviewPutDraft = (input: {
	id: string;
	content: DraftContent;
	createdAt: string;
	updatedAt: string;
}) =>
	call<DraftView>(
		'com.suibari.nagi.putDraft',
		'/xrpc/com.suibari.nagi.putDraft',
		{ method: 'POST', body: JSON.stringify(input) },
		'required',
	);
export const appviewDeleteDraft = (id: string) =>
	call<{ deleted: true }>(
		'com.suibari.nagi.deleteDraft',
		'/xrpc/com.suibari.nagi.deleteDraft',
		{ method: 'POST', body: JSON.stringify({ id }) },
		'required',
	);
export const getPositiveNews = (lang: 'ja' | 'en', cursor?: string) => {
	const params = new URLSearchParams({ limit: '20', lang });
	if (cursor) params.set('cursor', cursor);
	return withPublicFallback<NewsPage>(
		'com.suibari.nagi.getPositiveNews',
		`/xrpc/com.suibari.nagi.getPositiveNews?${params}`,
	);
};
/**
 * JST 暦日 1日分のニュース（NEWS-09）。`category` はカテゴリタブの ID。
 * 一覧と同じくビューアごとにミュート・年齢・リアクションが違うので、ログイン中は認証付きで取る。
 */
export const getNewsByDay = (date: string, lang: 'ja' | 'en', category?: string) => {
	const params = new URLSearchParams({ date, lang });
	if (category && category !== 'all') params.set('category', category);
	return withPublicFallback<NewsPage>(
		'com.suibari.nagi.getNewsByDay',
		`/xrpc/com.suibari.nagi.getNewsByDay?${params}`,
	);
};
/** お知らせ（UI-19）。全員に同じ内容なので、PDS プロキシを通さない。 */
export const getAnnouncements = async () => {
	const { announcements } = await call<{ announcements: unknown }>(
		'com.suibari.nagi.getAnnouncements',
		'/xrpc/com.suibari.nagi.getAnnouncements',
		{ signal: AbortSignal.timeout(10_000) },
		'none',
		undefined,
		{ quiet: true },
	);
	return announcements;
};
/** お知らせのリアクション（UI-21）。応答はお知らせの URI ごとの Map にして返す。 */
export const getAnnouncementReactions = async (uris: string[]) => {
	const params = new URLSearchParams(uris.map((uri) => ['uris', uri]));
	const { items } = await withPublicFallback<{
		items: { uri: string; reactions: ReactionView[] }[];
	}>(
		'com.suibari.nagi.getAnnouncementReactions',
		`/xrpc/com.suibari.nagi.getAnnouncementReactions?${params}`,
	);
	return new Map(items.map((item) => [item.uri, item.reactions]));
};
/** いまのbotたん（UI-14）。全員が同じ1枚を見る公開の値なので、PDS プロキシを通さない。 */
export const getBotSprite = () =>
	call<{ sprite: BotSpriteView | null }>('nagi.getBotSprite', '/api/bot-sprite', {}, 'none');
/**
 * ニュース1件。`/news/<rkey>` がプリレンダ済みでないとき（公開直後）だけ使う。
 *
 * `auth: 'none'` にしているのは、ビルドからも匿名で叩くため。PDS プロキシを通さないので
 * OAuth スコープの追加がいらず、24時間の認可キャッシュにも引っかからない。
 */
export const getNewsItem = (rkey: string, lang: 'ja' | 'en') =>
	call<{ news: NewsView; botActor?: ActorView }>(
		'com.suibari.nagi.getNewsItem',
		`/xrpc/com.suibari.nagi.getNewsItem?rkey=${encodeURIComponent(rkey)}&lang=${lang}`,
		{},
		'none',
	);
/** パーマリンクの「似ているニュース」。公開コンテンツなので AppView 直読み。 */
export const getSimilarNews = (rkey: string, lang: 'ja' | 'en', limit = 4) =>
	call<{ items: NewsView[] }>(
		'com.suibari.nagi.getSimilarNews',
		`/xrpc/com.suibari.nagi.getSimilarNews?${new URLSearchParams({ rkey, lang, limit: String(limit) })}`,
		{},
		'none',
	);
/**
 * パーマリンクの「みんなのコメント」（そのニュースを引用した投稿）。
 * ログイン中は本人のこっそり投稿とミュートを反映させたいので認証付きで取りに行く。
 */
export const getNewsQuotes = (uri: string, cursor?: string) => {
	const params = new URLSearchParams({ uri, limit: '10' });
	if (cursor) params.set('cursor', cursor);
	return withPublicFallback<TimelinePage>(
		'com.suibari.nagi.getNewsQuotes',
		`/xrpc/com.suibari.nagi.getNewsQuotes?${params}`,
	);
};
/** 索引対象ニュースの列挙。ビルドが prerender の entries と sitemap を作るために叩く。 */
export const listIndexableNews = (lang: 'ja' | 'en', cursor?: string) => {
	const params = new URLSearchParams({ limit: '200', lang });
	if (cursor) params.set('cursor', cursor);
	return call<NewsPage>(
		'com.suibari.nagi.listIndexableNews',
		`/xrpc/com.suibari.nagi.listIndexableNews?${params}`,
		{},
		'none',
	);
};
/**
 * ブログタブで公開を選んだ投稿。静的記事ページと sitemap の生成には閲覧者なしで使う。
 * 閲覧者付き（required）はミュートで絞った本人向けの一覧になる。
 */
export const listIndexableBlogs = (cursor?: string, auth: 'none' | 'required' = 'none') => {
	const params = new URLSearchParams({ limit: '200' });
	if (cursor) params.set('cursor', cursor);
	return call<{ items: IndexableBlog[]; cursor?: string; hasMore: boolean }>(
		'com.suibari.nagi.listIndexableBlogs',
		`/xrpc/com.suibari.nagi.listIndexableBlogs?${params}`,
		{},
		auth,
	);
};
export const getThread = (uri: string) =>
	call<{ thread: ThreadView }>(
		'com.suibari.nagi.getThread',
		`/xrpc/com.suibari.nagi.getThread?uri=${encodeURIComponent(uri)}`,
	);
/**
 * こっそり投稿は PDS レコードにせず AppView にだけ置く。よって createRecord ではなく
 * この手続きを通し、ensureRecord も呼ばない（PDS に取りに行く相手が居ない）。
 * 返る URI は著者 DID を含まない AppView 発行のもの。
 */
export const createKossoriPost = (input: {
	text: string;
	facets?: unknown;
	langs?: string[];
	createdAt: string;
	botSilent?: boolean;
	silentReply?: boolean;
	replyGate?: 'bot' | 'nobody';
	reply?: { root: { uri: string; cid: string }; parent: { uri: string; cid: string } };
}) =>
	call<{ uri: string; cid: string }>(
		'com.suibari.nagi.createKossoriPost',
		'/xrpc/com.suibari.nagi.createKossoriPost',
		{ method: 'POST', body: JSON.stringify(input) },
		'required',
	);

export type GuestAffirmationCredentials = { id: string; token: string };
export const createGuestAffirmation = (text: string, language: 'ja' | 'en') =>
	call<GuestAffirmationCredentials & { state: 'pending'; expiresAt: string }>(
		'com.suibari.nagi.createGuestAffirmation',
		'/xrpc/com.suibari.nagi.createGuestAffirmation',
		{ method: 'POST', body: JSON.stringify({ text, language }) },
		'none',
	);
export const getGuestAffirmation = (credentials: GuestAffirmationCredentials) =>
	call<{ state: 'pending' | 'processing' | 'posted' | 'failed'; reply?: string }>(
		'com.suibari.nagi.getGuestAffirmation',
		'/xrpc/com.suibari.nagi.getGuestAffirmation',
		{ method: 'POST', body: JSON.stringify(credentials) },
		'none',
	);
export const deleteGuestAffirmation = (credentials: GuestAffirmationCredentials) =>
	call<{ deleted: true }>(
		'com.suibari.nagi.deleteGuestAffirmation',
		'/xrpc/com.suibari.nagi.deleteGuestAffirmation',
		{ method: 'POST', body: JSON.stringify(credentials) },
		'none',
	);
/** こっそり投稿の削除。PDS に控えが無いので、これで本文は完全に消える。 */
export const deleteKossoriPost = (uri: string) =>
	call<{ deleted: boolean }>(
		'com.suibari.nagi.deleteKossoriPost',
		'/xrpc/com.suibari.nagi.deleteKossoriPost',
		{ method: 'POST', body: JSON.stringify({ uri }) },
		'required',
	);
export const ensureRecord = (uri: string, cid: string, oauthSession?: OAuthSession) =>
	call<{ uri: string; cid: string; indexed: true }>(
		'com.suibari.nagi.ensureRecord',
		'/xrpc/com.suibari.nagi.ensureRecord',
		{
			method: 'POST',
			body: JSON.stringify({ uri, cid }),
			signal: AbortSignal.timeout(3_000),
		},
		'required',
		oauthSession,
	);
// タグ投稿の検索。将来のキーワード検索も同じ /search 画面・同系エンドポイントへ相乗りできるよう
// tag を明示パラメータにする。
export const searchPosts = (tag: string, cursor?: string) => {
	const params = new URLSearchParams({ tag, limit: POST_PAGE_LIMIT });
	if (cursor) params.set('cursor', cursor);
	return withPublicFallback<TimelinePage>(
		'com.suibari.nagi.searchPosts',
		`/xrpc/com.suibari.nagi.searchPosts?${params}`,
	);
};
// 検索の出し分け。一致(exact) と botたんの気まぐれ(semantic)。未指定は従来のハイブリッド。
export type SearchMode = 'exact' | 'semantic';

// 自由文キーワード検索。tag 検索と同じ /search 画面に相乗り。
export const searchPostsByQuery = (q: string, cursor?: string, mode?: SearchMode) => {
	const params = new URLSearchParams({ q, limit: POST_PAGE_LIMIT });
	if (cursor) params.set('cursor', cursor);
	if (mode) params.set('mode', mode);
	return withPublicFallback<TimelinePage>(
		'com.suibari.nagi.searchPosts',
		`/xrpc/com.suibari.nagi.searchPosts?${params}`,
	);
};

// ニュースの自由文検索（意味検索＋語彙一致）。公開コンテンツなので AppView 直読み。
export const searchNewsByQuery = (
	q: string,
	lang: 'ja' | 'en',
	cursor?: string,
	mode?: SearchMode,
) => {
	const params = new URLSearchParams({ q, lang });
	if (cursor) params.set('cursor', cursor);
	if (mode) params.set('mode', mode);
	return call<NewsPage>(
		'com.suibari.nagi.searchNews',
		`/xrpc/com.suibari.nagi.searchNews?${params}`,
		{},
		'none',
	);
};
type GetProfileOptions = {
	filter?: ProfileFeedFilter;
	cursor?: string;
	limit?: number;
	/** 選ばれた投稿にぶら下がる返信を、通常タイムラインと同じ会話単位で返す。 */
	group?: boolean;
	/** 分析コメント・名刺データの表示言語。省略による日本語フォールバックを防ぐため必須。 */
	lang: 'ja' | 'en';
};
export function getProfile(
	actor: string,
	opts: GetProfileOptions & { filter: 'reactions' },
): Promise<ProfileReactionPage>;
export function getProfile(
	actor: string,
	opts: GetProfileOptions & {
		filter?: Exclude<ProfileFeedFilter, 'reactions'>;
	},
): Promise<ProfilePage>;
export function getProfile(actor: string, opts: GetProfileOptions) {
	const params = new URLSearchParams({ actor });
	if (opts.filter) params.set('filter', opts.filter);
	if (opts.cursor) params.set('cursor', opts.cursor);
	if (opts.group) params.set('group', 'true');
	params.set('limit', String(opts.limit ?? POST_PAGE_LIMIT));
	params.set('lang', opts.lang);
	return call<ProfilePage | ProfileReactionPage>(
		'com.suibari.nagi.getProfile',
		`/xrpc/com.suibari.nagi.getProfile?${params}`,
	);
}
export const getProfileWebsite = (actor: string) =>
	call<{ card?: LinkCardView }>(
		'com.suibari.nagi.getProfileWebsite',
		`/xrpc/com.suibari.nagi.getProfileWebsite?actor=${encodeURIComponent(actor)}`,
		{},
		'none',
	);
export const getProfileApps = (actor: string) =>
	call<{ apps: ProfileAppView[] }>(
		'com.suibari.nagi.getProfileApps',
		`/xrpc/com.suibari.nagi.getProfileApps?actor=${encodeURIComponent(actor)}`,
		{},
		'none',
	);
/**
 * 日記は本人だけが読む。日記ページから自分の DID で呼ぶ。
 * 年間グラフは from/to を1組で渡す。moods を付けると感情グラフの点も返る。
 */
export const getDiaries = (
	actor: string,
	opts: {
		month?: string;
		from?: string;
		to?: string;
		cursor?: string;
		moods?: boolean;
		/** moods と一緒に、Bluesky の過去投稿から作った点も別配列で受け取る（API-23）。 */
		blueskyMoods?: boolean;
	} = {},
) => {
	const params = new URLSearchParams({ actor });
	if (opts.month) params.set('month', opts.month);
	if (opts.from) params.set('from', opts.from);
	if (opts.to) params.set('to', opts.to);
	if (opts.moods) params.set('moods', 'true');
	if (opts.moods && opts.blueskyMoods) params.set('blueskyMoods', 'true');
	if (opts.cursor) params.set('cursor', opts.cursor);
	return call<DiaryPage>(
		'com.suibari.nagi.getDiaries',
		`/xrpc/com.suibari.nagi.getDiaries?${params}`,
		{},
		'required',
	);
};
/**
 * 感情グラフの点（自分の投稿の気分）を直す。valence を省くと botたん（LLM）の値に戻す。
 * 返りの mood が無ければ、戻した結果グラフから外れた（中立だった・採点し直し待ち）ということ。
 */
export const setPostMood = (input: { uri: string; valence?: number }) =>
	call<{ mood?: DiaryMoodView }>(
		'com.suibari.nagi.setPostMood',
		'/xrpc/com.suibari.nagi.setPostMood',
		{ method: 'POST', body: JSON.stringify(input) },
		'required',
	);
export const getRadioTrack = () =>
	call<RadioTrackResponse>(
		'com.suibari.nagi.getRadioTrack',
		'/xrpc/com.suibari.nagi.getRadioTrack',
		{},
		'required',
	);
export const getRadioHistory = (cursor?: string) => {
	const params = new URLSearchParams();
	if (cursor) params.set('cursor', cursor);
	return call<RadioHistoryResponse>(
		'com.suibari.nagi.getRadioHistory',
		`/xrpc/com.suibari.nagi.getRadioHistory${params.size ? `?${params}` : ''}`,
		{},
		'required',
	);
};
export const getHomeDigest = () =>
	call<HomeDigestResponse>(
		'com.suibari.nagi.getHomeDigest',
		'/xrpc/com.suibari.nagi.getHomeDigest',
		{},
		'required',
	);
export const ackHomeDigest = (digest: Pick<HomeDigest, 'digestId' | 'coveredUntil'>) =>
	call<Record<string, never>>(
		'com.suibari.nagi.ackHomeDigest',
		'/xrpc/com.suibari.nagi.ackHomeDigest',
		{
			method: 'POST',
			body: JSON.stringify({ digestId: digest.digestId, coveredUntil: digest.coveredUntil }),
		},
		'required',
	);
export const markRadioSeen = (slotKey: string) =>
	call<{ lastSeenSlotKey: string }>(
		'com.suibari.nagi.markRadioSeen',
		'/xrpc/com.suibari.nagi.markRadioSeen',
		{ method: 'POST', body: JSON.stringify({ slotKey }) },
		'required',
	);
/**
 * 自分年表。1ページ＝1年ぶんで、cursor は次に返す年（"2025"）。
 * 日記と同じく本人専用なので auth は 'required'（他人の DID を渡すとサーバが 403 を返す）。
 */
export const getChronicle = (actor: string, opts: { cursor?: string; lang?: string } = {}) => {
	const params = new URLSearchParams({ actor });
	if (opts.cursor) params.set('cursor', opts.cursor);
	if (opts.lang) params.set('lang', opts.lang);
	return call<ChroniclePage>(
		'com.suibari.nagi.getChronicle',
		`/xrpc/com.suibari.nagi.getChronicle?${params}`,
		{},
		'required',
	);
};
export const searchActors = (
	query: string,
	limit = 10,
	mode?: SearchMode,
	signal?: AbortSignal,
) => {
	const params = new URLSearchParams({
		q: query,
		limit: String(Math.min(20, Math.max(1, limit))),
	});
	if (mode) params.set('mode', mode);
	return call<SearchActorsResult>(
		'com.suibari.nagi.searchActors',
		`/xrpc/com.suibari.nagi.searchActors?${params}`,
		{ signal },
		'none',
	);
};
// 投稿欄の #タグ候補。既存タグを前方一致で返す（q は # を除いた入力）。公開情報なので AppView 直読み。
export const searchTags = (query: string, limit = 10, signal?: AbortSignal) => {
	const params = new URLSearchParams({
		q: query,
		limit: String(Math.min(20, Math.max(1, limit))),
	});
	return call<SearchTagsResult>(
		'com.suibari.nagi.searchTags',
		`/xrpc/com.suibari.nagi.searchTags?${params}`,
		{ signal },
		'none',
	);
};
// ログイン画面のサジェスト用。ログイン時点ではまだ Nagi ユーザーですらないため、
// Nagi AppView を経由せず未認証で叩ける公開 Bsky AppView を直接叩く。
const BSKY_PUBLIC = 'https://public.api.bsky.app';
export const searchActorsTypeahead = async (
	query: string,
	limit = 8,
	signal?: AbortSignal,
): Promise<SearchActorsResult> => {
	const q = query.trim();
	if (!q) return { actors: [] };
	const url = `${BSKY_PUBLIC}/xrpc/app.bsky.actor.searchActorsTypeahead?q=${encodeURIComponent(q)}&limit=${Math.min(10, Math.max(1, limit))}`;
	const res = await fetch(url, { signal });
	if (!res.ok) return { actors: [] };
	return res.json() as Promise<SearchActorsResult>;
};
export const searchEmojis = (
	opts: {
		q?: string;
		/** 名前に加えて意味でも探す。q が必要。1ページだけ返す（cursor は無い）。 */
		semantic?: boolean;
		/** semantic のとき、Unicode 絵文字も unicode に入れて返す。 */
		includeUnicode?: boolean;
		/** semantic のとき、名前の一致度が同じならこのリポジトリの絵文字を先に並べる。 */
		preferRepo?: string;
		repo?: string;
		excludeRepo?: string;
		limit?: number;
		cursor?: string;
		signal?: AbortSignal;
	} = {},
) => {
	const params = new URLSearchParams();
	if (opts.q) params.set('q', opts.q);
	if (opts.semantic) params.set('semantic', 'true');
	if (opts.includeUnicode) params.set('includeUnicode', 'true');
	if (opts.preferRepo) params.set('preferRepo', opts.preferRepo);
	if (opts.repo) params.set('repo', opts.repo);
	if (opts.excludeRepo) params.set('excludeRepo', opts.excludeRepo);
	params.set('limit', String(Math.min(100, Math.max(1, opts.limit ?? 50))));
	if (opts.cursor) params.set('cursor', opts.cursor);
	return call<{ emojis: EmojiView[]; unicode?: UnicodeEmojiView[]; cursor?: string }>(
		'com.suibari.nagi.searchEmojis',
		`/xrpc/com.suibari.nagi.searchEmojis?${params}`,
		{ signal: opts.signal },
		'none',
		undefined,
		{ quiet: true },
	);
};
/** 投稿の URI から、意味の合うカスタム絵文字の候補を引く（EMOJI-15）。本文は AppView が引く。 */
export const suggestEmojis = (input: { uri: string; limit: number }, signal?: AbortSignal) =>
	call<{ emojis: Array<{ emoji: EmojiView; explanation?: EmojiExplanationText }> }>(
		'com.suibari.nagi.suggestEmojis',
		'/xrpc/com.suibari.nagi.suggestEmojis',
		{ method: 'POST', body: JSON.stringify(input), signal },
		'required',
		undefined,
		{ quiet: true },
	);
export const getEmoji = (uri: string) =>
	call<{ emoji: EmojiView }>(
		'com.suibari.nagi.getEmoji',
		`/xrpc/com.suibari.nagi.getEmoji?uri=${encodeURIComponent(uri)}`,
		{},
		'none',
		undefined,
		{ quiet: true },
	);
/** 渡した絵文字のうち運営が全体非表示にしたもの（API-21）。1回に50件まで。 */
export const getOperatorHiddenEmojis = (uris: string[]) => {
	const params = new URLSearchParams();
	for (const uri of uris) params.append('uris', uri);
	return call<{ uris: string[] }>(
		'com.suibari.nagi.getOperatorHiddenEmojis',
		`/xrpc/com.suibari.nagi.getOperatorHiddenEmojis?${params}`,
		{},
		'none',
	);
};
/**
 * 渡した絵文字の解説（API-32）。解説のある絵文字の分だけ返る。1回に50件まで。
 * ホバーのたびに引くので、回数制限の案内は出さない（解説が出ないだけにする）。
 */
export const getEmojiExplanations = (uris: string[], signal?: AbortSignal) => {
	const params = new URLSearchParams();
	for (const uri of uris) params.append('uris', uri);
	return call<{ explanations: EmojiExplanationView[] }>(
		'com.suibari.nagi.getEmojiExplanations',
		`/xrpc/com.suibari.nagi.getEmojiExplanations?${params}`,
		{ signal },
		'none',
		undefined,
		{ quiet: true, retryRateLimit: false },
	);
};
/** 絵文字の解説の報告の理由（EMOJI-12・API-36）。AppView の EXPLANATION_REPORT_REASONS と揃えること。 */
export type EmojiExplanationReportReason = 'wrongOrigin' | 'hurtful' | 'other';
/** 報告に添える正しい元ネタの上限（API-36）。AppView と揃えること。 */
export const EMOJI_EXPLANATION_HINT_MAX = 500;
/**
 * 絵文字の解説を運営に報告する（EMOJI-12・API-36）。解説は消えず、運営の確認の一覧に載る。
 * 1人が同じ解説に送れるのは1件で、送り直すと理由を置き換える。
 * `hint`（正しい元ネタ）は任意。前後の空白を除き、空なら送らない。
 */
export const reportEmojiExplanation = ({
	emoji,
	reason,
	hint,
}: {
	emoji: string;
	reason: EmojiExplanationReportReason;
	hint?: string;
}) =>
	call<Record<string, never>>(
		'com.suibari.nagi.reportEmojiExplanation',
		'/xrpc/com.suibari.nagi.reportEmojiExplanation',
		{
			method: 'POST',
			body: JSON.stringify({ emoji, reason, hint: hint?.trim() || undefined }),
		},
		'required',
	);
/**
 * えもじずかんのコメント一覧（API-41）。古い順で、解説の更新の区切りが混ざる。
 * ログイン中は認証付き（AppView がミュートを除く）で読み、認証だけ断られたら公開へ落とす。
 */
export const getEmojiComments = (uri: string, cursor?: string) => {
	const params = new URLSearchParams({ uri });
	if (cursor) params.set('cursor', cursor);
	return withPublicFallback<EmojiCommentsView>(
		'com.suibari.nagi.getEmojiComments',
		`/xrpc/com.suibari.nagi.getEmojiComments?${params}`,
	);
};
/** 区切りから開く以前の解説（API-42）。認証不要。取り下げた版は本文を返さない。 */
export const getEmojiExplanationHistory = (uri: string, cid: string) =>
	call<EmojiExplanationHistoryView>(
		'com.suibari.nagi.getEmojiExplanationHistory',
		`/xrpc/com.suibari.nagi.getEmojiExplanationHistory?${new URLSearchParams({ uri, cid })}`,
		{},
		'none',
	);
/** えもじずかんの一覧（API-33）。最近登録された絵文字と、よく使われている絵文字。 */
export const getEmojiGuide = (recentLimit: number, popularLimit: number) =>
	call<Partial<EmojiGuideView>>(
		'com.suibari.nagi.getEmojiGuide',
		`/xrpc/com.suibari.nagi.getEmojiGuide?recentLimit=${recentLimit}&popularLimit=${popularLimit}`,
		{},
		'none',
	);
/** えもじずかんの詳細1枚分（API-40）。「くわしく」を開いたときだけ引く。 */
export const getEmojiCard = (uri: string, signal?: AbortSignal) =>
	call<Partial<EmojiCardView>>(
		'com.suibari.nagi.getEmojiCard',
		`/xrpc/com.suibari.nagi.getEmojiCard?uri=${encodeURIComponent(uri)}`,
		{ signal },
		'none',
	);
export const getNotifications = () =>
	call<Page<NotificationView>>(
		'com.suibari.nagi.getNotifications',
		'/xrpc/com.suibari.nagi.getNotifications',
		{},
		'required',
	);
export const getUnreadCount = (oauthSession?: OAuthSession) =>
	call<{ count: number }>(
		'com.suibari.nagi.getUnreadCount',
		'/xrpc/com.suibari.nagi.getUnreadCount',
		{},
		'required',
		oauthSession,
	);
// ミュートは非公開情報なので必ず認証必須（公開フォールバックは付けない）。
export const getMutes = (hints?: CallHints) =>
	call<MutesView>(
		'com.suibari.nagi.getMutes',
		'/xrpc/com.suibari.nagi.getMutes',
		{},
		'required',
		undefined,
		hints,
	);
export const appviewSetMute = (subjectType: MuteSubjectType, subject: string, muted: boolean) =>
	call<{ muted: boolean }>(
		'com.suibari.nagi.setMute',
		'/xrpc/com.suibari.nagi.setMute',
		{ method: 'POST', body: JSON.stringify({ subjectType, subject, muted }) },
		'required',
	);
// ホームリストは非公開情報。公開フォールバックや viewer DID パラメータを追加しないこと。
export const getPrivateList = (hints?: CallHints) =>
	call<PrivateListView>(
		'com.suibari.nagi.getPrivateList',
		'/xrpc/com.suibari.nagi.getPrivateList',
		{},
		'required',
		undefined,
		hints,
	);
export const appviewSetPrivateListMember = (memberDid: string, included: boolean) =>
	call<{ memberDid: string; included: boolean }>(
		'com.suibari.nagi.setPrivateListMember',
		'/xrpc/com.suibari.nagi.setPrivateListMember',
		{ method: 'POST', body: JSON.stringify({ memberDid, included }) },
		'required',
	);
/** Bluesky 過去投稿の取り込み（API-22）。本人専用なので公開フォールバックを付けない。 */
export const getBlueskyMoodImport = () =>
	call<BlueskyMoodImportView>(
		'com.suibari.nagi.getBlueskyMoodImport',
		'/xrpc/com.suibari.nagi.getBlueskyMoodImport',
		{},
		'required',
	);
const moodImportProcedure = (name: string) => () =>
	call<BlueskyMoodImportView>(
		`com.suibari.nagi.${name}`,
		`/xrpc/com.suibari.nagi.${name}`,
		{ method: 'POST' },
		'required',
	);
/** 開始。取得待ち・採点中・完了なら何もせず状態を返す。完了を作り直すには先に削除する。 */
export const startBlueskyMoodImport = moodImportProcedure('startBlueskyMoodImport');
/** 取得待ち・採点中を止める。採点済みの分も残らない。 */
export const cancelBlueskyMoodImport = moodImportProcedure('cancelBlueskyMoodImport');
/** 作った点をすべて消し、未開始に戻す。 */
export const deleteBlueskyMoodImport = moodImportProcedure('deleteBlueskyMoodImport');
/** 1回に照会できる DID の数（API-24。AppView は未実装）。 */
export const GET_PROFILES_LIMIT = 100;
/** DID のうち Nagi を使っている相手だけを返す（API-24。AppView は未実装）。 */
export const getProfiles = (dids: string[], hints?: CallHints) => {
	if (dids.length > GET_PROFILES_LIMIT) throw new Error('Too many actors');
	const params = new URLSearchParams();
	for (const did of dids) params.append('actors', did);
	return call<{ actors: ActorView[] }>(
		'com.suibari.nagi.getProfiles',
		`/xrpc/com.suibari.nagi.getProfiles?${params}`,
		{},
		'required',
		undefined,
		hints,
	);
};
export const appviewGetBookmarkFolders = (lang: 'ja' | 'en', oauthSession?: OAuthSession) =>
	call<BookmarkFoldersView>(
		'com.suibari.nagi.getBookmarkFolders',
		`/xrpc/com.suibari.nagi.getBookmarkFolders?lang=${lang}`,
		{},
		'required',
		oauthSession,
	);
export const appviewPutBookmarkFolder = (input: { id?: string; name: string; lang: 'ja' | 'en' }) =>
	call<BookmarkFolderView>(
		'com.suibari.nagi.putBookmarkFolder',
		'/xrpc/com.suibari.nagi.putBookmarkFolder',
		{ method: 'POST', body: JSON.stringify(input) },
		'required',
	);
export const appviewDeleteBookmarkFolder = (id: string) =>
	call<{ deleted: true }>(
		'com.suibari.nagi.deleteBookmarkFolder',
		'/xrpc/com.suibari.nagi.deleteBookmarkFolder',
		{ method: 'POST', body: JSON.stringify({ id }) },
		'required',
	);
export const getBookmarkStates = (uris: string[], oauthSession?: OAuthSession) =>
	call<{ states: BookmarkStateView[] }>(
		'com.suibari.nagi.getBookmarkStates',
		'/xrpc/com.suibari.nagi.getBookmarkStates',
		{ method: 'POST', body: JSON.stringify({ uris }) },
		'required',
		oauthSession,
	);
export const getBookmarks = (input: {
	folderId?: string;
	cursor?: string;
	limit?: number;
	lang: 'ja' | 'en';
	q?: string;
}) => {
	const params = new URLSearchParams({ lang: input.lang, limit: String(input.limit ?? 30) });
	if (input.folderId) params.set('folderId', input.folderId);
	if (input.cursor) params.set('cursor', input.cursor);
	if (input.q) params.set('q', input.q);
	return call<BookmarksPage>(
		'com.suibari.nagi.getBookmarks',
		`/xrpc/com.suibari.nagi.getBookmarks?${params}`,
		{},
		'required',
	);
};
export const appviewPutBookmark = (folderId: string, subjectUri: string) =>
	call<BookmarkStateView>(
		'com.suibari.nagi.putBookmark',
		'/xrpc/com.suibari.nagi.putBookmark',
		{ method: 'POST', body: JSON.stringify({ folderId, subjectUri }) },
		'required',
	);
export const appviewDeleteBookmark = (subjectUri: string) =>
	call<{ deleted: true }>(
		'com.suibari.nagi.deleteBookmark',
		'/xrpc/com.suibari.nagi.deleteBookmark',
		{ method: 'POST', body: JSON.stringify({ subjectUri }) },
		'required',
	);
// 同期する設定（既読位置・お気に入り絵文字）。既読位置は閲覧履歴そのものなので、
// ミュートと同じく公開フォールバックは付けず必ず認証必須で叩く。
export const getPreferences = async (oauthSession?: OAuthSession) => {
	const current = oauthSession ?? get(session);
	const order = preferencesViewCache.begin();
	const view = await call<PreferencesView>(
		'com.suibari.nagi.getPreferences',
		'/xrpc/com.suibari.nagi.getPreferences',
		{},
		'required',
		oauthSession,
	);
	if (current) preferencesViewCache.remember(current, order, view);
	return view;
};
export const appviewPutPreferences = async (
	input: PutPreferencesInput,
	oauthSession?: OAuthSession,
) => {
	const current = oauthSession ?? get(session);
	if (current) preferencesViewCache.invalidate(current);
	try {
		const view = await call<PreferencesView>(
			'com.suibari.nagi.putPreferences',
			'/xrpc/com.suibari.nagi.putPreferences',
			{ method: 'POST', body: JSON.stringify(input) },
			'required',
			oauthSession,
		);
		if (current) {
			preferencesViewCache.invalidate(current);
			preferencesViewCache.remember(current, preferencesViewCache.begin(), view);
		}
		return view;
	} catch (error) {
		// 失敗に見えても保存済みのことがあるので、保存中に取った値も捨てる。
		if (current) preferencesViewCache.invalidate(current);
		throw error;
	}
};
/**
 * ポストおたすけの応答。emojis は書き進めているときに添える絵文字の候補（0〜1件、POST-16・API-39）。
 * 項目を返さない AppView もあるので任意にする（API-38）。
 */
export type PostAssistView = {
	message: string;
	emojis?: { emoji: EmojiView; explanation?: EmojiExplanationText }[];
};
/**
 * ポストおたすけ。書きかけの本文から botたんのひとことを生成する。
 * 本文を URL に載せないよう procedure で送り、本人の日記を材料にするので認証必須。
 */
export const generatePostAssist = (
	input: {
		text: string;
		mode: 'affirm' | 'question';
		lang: 'ja' | 'en';
		today: string;
		previous: string[];
	},
	signal?: AbortSignal,
) =>
	call<PostAssistView>(
		'com.suibari.nagi.generatePostAssist',
		'/xrpc/com.suibari.nagi.generatePostAssist',
		{ method: 'POST', body: JSON.stringify(input), signal },
		'required',
	);

/**
 * 3行日記の「botたんに相談」。日記の日付の0時から今まで（from〜to）の本人の投稿から、
 * 空いている行の候補を作る。入力済みの行はそのまま返る。投稿はしない。
 */
export const generateTrilinesAssist = (
	input: { from: string; to: string; lines: string[]; lang: 'ja' | 'en' },
	signal?: AbortSignal,
) =>
	call<{ lines: string[]; reason?: 'noPosts' }>(
		'com.suibari.nagi.generateTrilinesAssist',
		'/xrpc/com.suibari.nagi.generateTrilinesAssist',
		{ method: 'POST', body: JSON.stringify(input), signal },
		'required',
	);

// カードの所持状況は公開情報。自分の drawStatus と未反映の控えだけ認証付きで返る。
// 図鑑は publicOnly で先に出し、本人向け情報は requireViewer であとから補う。
export const getCards = (
	actor: string,
	options: { publicOnly?: boolean; requireViewer?: boolean } = {},
) => {
	const lxm = 'com.suibari.nagi.getCards';
	const path = `/xrpc/${lxm}?actor=${encodeURIComponent(actor)}`;
	return options.publicOnly
		? call<CardCollectionView>(lxm, path, {}, 'none')
		: options.requireViewer
			? call<CardCollectionView>(lxm, path, {}, 'required')
			: withPublicFallback<CardCollectionView>(lxm, path);
};
/**
 * アドベントカレンダー。公開情報なので未認証でも読める。ログイン中は閲覧者付きで取り、
 * ミュートした相手のカードを伏せた日（mutedDays）を受け取る（SEASON-03）。権限不足なら
 * 公開の取得へ落ちるので、呼び出し側が手元のミュート一覧で伏せる日を補う。
 */
export const getAdventCalendar = (year?: number) => {
	const lxm = 'com.suibari.nagi.getAdventCalendar';
	const path = `/xrpc/${lxm}${year ? `?year=${year}` : ''}`;
	return get(session)
		? withPublicFallback<AdventCalendarView>(lxm, path)
		: call<AdventCalendarView>(lxm, path, {}, 'none');
};
/**
 * アドカレのプレゼントカード（SEASON-21）。公開URLの値で引く。ミュートは呼び出し側が
 * 手元の一覧で伏せる（API-15）ので、閲覧者を伴わずに取る。
 */
export const getAdventPresent = (token: string) => {
	const lxm = 'com.suibari.nagi.getAdventPresent';
	return call<AdventPresentView>(
		lxm,
		`/xrpc/${lxm}?token=${encodeURIComponent(token)}`,
		{},
		'none',
	);
};
/**
 * ふりかえり（SEASON-04〜07）。本人には回数込みで返り、ほかの人にはシェア中だけ回数抜きで返る。
 * 本人の結果は認証が要るので、権限不足は呼び出し側で再認可へ案内する。
 */
export const getWrapped = (
	actor: string,
	year?: number,
	auth: 'optional' | 'required' | 'none' = 'optional',
	{ preview = false, refresh = false }: { preview?: boolean; refresh?: boolean } = {},
) => {
	const lxm = 'com.suibari.nagi.getWrapped';
	// refresh はプレビューの総評・流行語大賞の作り直し（SEASON-28）。preview と一緒のときだけ送る。
	const query = new URLSearchParams({
		actor,
		...(year ? { year: String(year) } : {}),
		...(preview ? { preview: '1' } : {}),
		...(preview && refresh ? { refresh: '1' } : {}),
	});
	return call<WrappedView>(lxm, `/xrpc/${lxm}?${query}`, {}, auth);
};
export const putWrappedShare = (year: number, shared: boolean) =>
	call<{ shared: boolean }>(
		'com.suibari.nagi.putWrappedShare',
		'/xrpc/com.suibari.nagi.putWrappedShare',
		{ method: 'POST', body: JSON.stringify({ year, shared }) },
		'required',
	);
/** 初凪の紐（SEASON-11）。公開情報なので、権限不足なら公開の取得へ落とす。 */
export const getOmikujiBoard = (year?: number, { preview = false }: { preview?: boolean } = {}) => {
	const lxm = 'com.suibari.nagi.getOmikujiBoard';
	const query = new URLSearchParams({
		...(year ? { year: String(year) } : {}),
		...(preview ? { preview: '1' } : {}),
	});
	const path = `/xrpc/${lxm}${query.size ? `?${query}` : ''}`;
	// プレビュー（SEASON-28）は運営者の認証が要るので、公開の取得へ落とさない。
	if (preview) return call<OmikujiBoardView>(lxm, path, {}, 'required');
	return get(session)
		? withPublicFallback<OmikujiBoardView>(lxm, path)
		: call<OmikujiBoardView>(lxm, path, {}, 'none');
};
export const getOmikuji = (actor: string, year?: number) => {
	const lxm = 'com.suibari.nagi.getOmikuji';
	const query = new URLSearchParams({ actor, ...(year ? { year: String(year) } : {}) });
	const path = `/xrpc/${lxm}?${query}`;
	return get(session)
		? withPublicFallback<OmikujiView | OmikujiMutedView | OmikujiUnavailableView>(lxm, path)
		: call<OmikujiView | OmikujiMutedView | OmikujiUnavailableView>(lxm, path, {}, 'none');
};
export const drawOmikuji = () =>
	call<OmikujiMineView>(
		'com.suibari.nagi.drawOmikuji',
		'/xrpc/com.suibari.nagi.drawOmikuji',
		{ method: 'POST', body: '{}' },
		'required',
	);
/** ゲストの端末が引く（SEASON-29）。解説待ちの呼び直しも同じ API を使う。 */
export const drawGuestOmikuji = (deviceToken: string) =>
	call<GuestOmikujiView>(
		'com.suibari.nagi.drawGuestOmikuji',
		'/xrpc/com.suibari.nagi.drawGuestOmikuji',
		{ method: 'POST', body: JSON.stringify({ deviceToken }) },
		'none',
	);
export const tieOmikuji = (slot: number) =>
	call<OmikujiMineView>(
		'com.suibari.nagi.tieOmikuji',
		'/xrpc/com.suibari.nagi.tieOmikuji',
		{ method: 'POST', body: JSON.stringify({ slot }) },
		'required',
	);
/**
 * ゼンカツ！の、ある1日のお題と全回答（新着順）。
 *
 * 記録は公開情報なので未認証でも読めるが、認証していれば viewer（提出済みか・今日出せる札）が
 * 付く。既定は権限不足なら公開取得へ落とす。盤面は publicOnly でお題を先に出し、
 * requireViewer で認証エラーを受け取って再認可を案内する。
 */
export const getZenkatsu = (
	params: { date?: string; cursor?: string; limit?: number } = {},
	options: { publicOnly?: boolean; requireViewer?: boolean } = {},
) => {
	const query = new URLSearchParams();
	if (params.date) query.set('date', params.date);
	if (params.cursor) query.set('cursor', params.cursor);
	if (params.limit) query.set('limit', String(params.limit));
	const suffix = query.size ? `?${query}` : '';
	const lxm = 'com.suibari.nagi.getZenkatsu';
	const path = `/xrpc/${lxm}${suffix}`;
	return options.publicOnly
		? call<ZenkatsuFeed>(lxm, path, {}, 'none')
		: options.requireViewer
			? call<ZenkatsuFeed>(lxm, path, {}, 'required')
			: withPublicFallback<ZenkatsuFeed>(lxm, path);
};
/**
 * **開発専用**: 今日のゼンカツ提出を消して、もう一度出せるようにする。
 *
 * ゼンカツは1日1回なので、そのままでは総評や演出を1日1度しか確かめられない。
 * AppView 側は開発モードでないとルート自体を登録しないので、本番では 404 になる。
 */
export const resetZenkatsu = () =>
	call<{ deleted: number }>(
		'com.suibari.nagi.resetZenkatsu',
		'/xrpc/com.suibari.nagi.resetZenkatsu',
		{ method: 'POST' },
		'required',
	);
/** レコード。自分が成立させたコンボと5種類のトロフィー（旧賞の履歴も含む）。要認証。 */
export const getZenkatsuDeck = () =>
	call<ZenkatsuDeckView>(
		'com.suibari.nagi.getZenkatsuDeck',
		'/xrpc/com.suibari.nagi.getZenkatsuDeck',
		undefined,
		'required',
	);
/**
 * 全肯定カードのニュース。公開情報。
 *
 * 認証していれば自分の押したリアクションが `reactedByMe` で返るので、既定は認証付きで取る。
 * 権限が足りない古いセッションは公開取得へ落ちるだけで、一覧そのものは読める。
 */
export const getCardNews = (params: { cursor?: string; limit?: number } = {}) => {
	const query = new URLSearchParams();
	if (params.cursor) query.set('cursor', params.cursor);
	if (params.limit) query.set('limit', String(params.limit));
	const suffix = query.size ? `?${query}` : '';
	const lxm = 'com.suibari.nagi.getCardNews';
	return withPublicFallback<CardNewsFeed>(lxm, `/xrpc/${lxm}${suffix}`);
};
/** DID の無い端末に、通常枠と同じ抽選ロジックで当日の1枚を返す。 */
export const drawGuestCard = (deviceToken: string) =>
	call<GuestCardDrawResult>(
		'com.suibari.nagi.drawGuestCard',
		'/xrpc/com.suibari.nagi.drawGuestCard',
		{ method: 'POST', body: JSON.stringify({ deviceToken }) },
		'none',
	);
/**
 * 通常枠のカードを1枚引く。同じ日の再送は冪等。
 * source=anniversary は抽選ではなく、その日が記念日なら未受領ぶんをまとめて受け取る
 * （1日1回の枠を消費しない。結果は result.cards に全部入る）。
 */
export const drawCard = (
	input: { source?: 'my_nagi'; guestToken?: string } | { source: 'anniversary' } = {},
) =>
	call<DrawCardResult>(
		'com.suibari.nagi.drawCard',
		'/xrpc/com.suibari.nagi.drawCard',
		{ method: 'POST', body: JSON.stringify(input) },
		'required',
	);
/** 自分の投稿にリアクションを付けた送り手の全件（API-16）。リアクションの通報で選ぶ。 */
export const getReactionSenders = (uri: string) =>
	call<{ senders: ReactionSenderView[] }>(
		'com.suibari.nagi.getReactionSenders',
		`/xrpc/com.suibari.nagi.getReactionSenders?uri=${encodeURIComponent(uri)}`,
		{},
		'required',
	);
/** 通報・フィードバックの理由。AppView の REPORT_REASONS と揃えること。 */
export type ReportReason = 'spam' | 'harassment' | 'sensitive' | 'botResponse' | 'other';
/**
 * 投稿（botたんの投稿を含む）や、投稿に付いたリアクションを運営に伝える。
 * reactor を付けると「この投稿にこの人が付けたリアクション」の通報になる。運営の Discord にだけ届く。
 */
export const createReport = (input: {
	subject: { uri: string; reactor?: string } | { emoji: string } | { emojiComment: string };
	reason: ReportReason;
	comment?: string;
}) =>
	call<Record<string, never>>(
		'com.suibari.nagi.createReport',
		'/xrpc/com.suibari.nagi.createReport',
		{ method: 'POST', body: JSON.stringify(input) },
		'required',
	);
/**
 * おすそわけボード。図鑑のカードごとの「ある／ない」と、置ける枚数・Ƶ 残高を返す。
 * はじめて開いたときに Ƶ が配られる（welcomeGranted）。要認証。
 */
export const getCardBoard = () =>
	call<CardBoardView>(
		'com.suibari.nagi.getCardBoard',
		'/xrpc/com.suibari.nagi.getCardBoard',
		undefined,
		'required',
	);
/**
 * だぶったカードをボードに置いて Ƶ を受け取る。mode=single は手元に1枚を残して置ける。
 * mode=all はカードごとにローテーションの3枚を残す（CARD-07）。
 */
export const donateCards = (
	input:
		{ mode: 'all' } | { mode: 'single'; card: { volume: number; id: number }; quantity?: number },
) =>
	call<DonateCardsResult>(
		'com.suibari.nagi.donateCards',
		'/xrpc/com.suibari.nagi.donateCards',
		{ method: 'POST', body: JSON.stringify(input) },
		'required',
	);
/**
 * まだ持っていないカードを Ƶ で受け取る。price は画面に出ていた額で、
 * それより高くなっていたら out_of_stock（ボードの AAR が取られ、botたんの額に戻った）。
 */
export const takeBoardCard = (input: { card: { volume: number; id: number }; price: number }) =>
	call<TakeBoardCardResult>(
		'com.suibari.nagi.takeBoardCard',
		'/xrpc/com.suibari.nagi.takeBoardCard',
		{ method: 'POST', body: JSON.stringify(input) },
		'required',
	);
/** ほしい宣言の付け外し（CARD-13）。持っているカードには付けられない（already_owned）。 */
export const putCardWant = (input: { card: { volume: number; id: number }; wanted: boolean }) =>
	call<PutCardWantResult>(
		'com.suibari.nagi.putCardWant',
		'/xrpc/com.suibari.nagi.putCardWant',
		{ method: 'POST', body: JSON.stringify(input) },
		'required',
	);
/**
 * botたんに絵文字を描いてもらう。描き終えると通知が届くので、待たずに画面を離れてよい。
 * 未完了の依頼は1人1件で、重なると already_active。
 */
export const createEmojiGeneration = (prompt: string) =>
	call<{ generation: EmojiGenerationView; estimatedWaitSeconds: number }>(
		'com.suibari.nagi.createEmojiGeneration',
		'/xrpc/com.suibari.nagi.createEmojiGeneration',
		{ method: 'POST', body: JSON.stringify({ prompt }) },
		'required',
	);
export const getEmojiGenerations = () =>
	call<{ generations: EmojiGenerationView[] }>(
		'com.suibari.nagi.getEmojiGenerations',
		'/xrpc/com.suibari.nagi.getEmojiGenerations',
		undefined,
		'required',
	);
/**
 * 姉妹アプリへ「サインイン済みのまま」移動するための短命チケットを取得する。
 * 発行対象は AppView が検証した viewerDid 固定で、こちらから DID は渡さない。
 */
export const createSsoTicket = (audience: string) =>
	call<{ ticket: string; expiresIn: number }>(
		'com.suibari.nagi.createSsoTicket',
		'/xrpc/com.suibari.nagi.createSsoTicket',
		{ method: 'POST', body: JSON.stringify({ audience }) },
		'required',
	);
export const updateSeen = (seenAt: string) =>
	call<{ updated: number }>(
		'com.suibari.nagi.updateSeen',
		'/xrpc/com.suibari.nagi.updateSeen',
		{ method: 'POST', body: JSON.stringify({ seenAt }) },
		'required',
	);
export const registerPushSubscription = (input: {
	endpoint: string;
	keys: { p256dh: string; auth: string };
	installationId?: string;
	capability?: string;
	/** 通知の文面の言語（NOTIFY-12）。 */
	locale?: 'ja' | 'en';
}) =>
	call<{ registered: boolean }>(
		'com.suibari.nagi.registerPushSubscription',
		'/xrpc/com.suibari.nagi.registerPushSubscription',
		{
			method: 'POST',
			body: JSON.stringify({
				installationId: input.installationId,
				capability: input.capability,
				endpoint: input.endpoint,
				keys: input.keys,
				...(input.locale ? { locale: input.locale } : {}),
			}),
		},
		'required',
	);
export const deletePushSubscription = (endpoint: string, reason: PushDisableReason) =>
	call<{ deleted: number }>(
		'com.suibari.nagi.deletePushSubscription',
		'/xrpc/com.suibari.nagi.deletePushSubscription',
		{ method: 'POST', body: JSON.stringify({ endpoint, reason }) },
		'required',
	);
export const refreshPushSubscription = (input: {
	installationId: string;
	capability: string;
	endpoint: string;
	keys: { p256dh: string; auth: string };
}) =>
	call<{ registered: boolean }>(
		'com.suibari.nagi.refreshPushSubscription',
		'/xrpc/com.suibari.nagi.refreshPushSubscription',
		{
			method: 'POST',
			body: JSON.stringify({
				installationId: input.installationId,
				capability: input.capability,
				endpoint: input.endpoint,
				keys: input.keys,
			}),
		},
		'none',
	);
export const deletePushInstallation = (
	input: { installationId: string; capability: string },
	reason: PushDisableReason,
) =>
	call<{ deleted: number }>(
		'com.suibari.nagi.deletePushInstallation',
		'/xrpc/com.suibari.nagi.deletePushInstallation',
		{
			method: 'POST',
			body: JSON.stringify({
				installationId: input.installationId,
				capability: input.capability,
				reason,
			}),
		},
		'none',
	);
export const translatePost = (uri: string, targetLang: string) =>
	call<{ text: string }>(
		'com.suibari.nagi.translatePost',
		'/xrpc/com.suibari.nagi.translatePost',
		{ method: 'POST', body: JSON.stringify({ uri, targetLang }) },
		'none',
	);
export const translatePosts = (
	uris: string[],
	targetLang: string,
	options: { cacheOnly?: boolean; signal?: AbortSignal } = {},
) =>
	call<TranslationBatchResult>(
		'com.suibari.nagi.translatePosts',
		'/xrpc/com.suibari.nagi.translatePosts',
		{
			method: 'POST',
			body: JSON.stringify({
				uris,
				targetLang,
				...(options.cacheOnly ? { cacheOnly: true } : {}),
			}),
			signal: options.signal,
		},
		'none',
	);
export const getCachedTranslations = (uris: string[], targetLang: string, signal?: AbortSignal) =>
	translatePosts(uris, targetLang, { cacheOnly: true, signal });
/**
 * Nagi の利用登録。ログイン画面で規約に同意してサインインした本人が呼ぶ。
 * 利用者の正本は AppView にあり、登録の無いアカウントの書き込みは取り込まれない。
 * 何度呼んでもよい（初回の登録時刻は変わらない）。
 */
export const registerAccount = (oauthSession?: OAuthSession) =>
	call<{ registered: true; created: boolean }>(
		'com.suibari.nagi.register',
		'/xrpc/com.suibari.nagi.register',
		{ method: 'POST' },
		'required',
		oauthSession,
	);
export const deleteAccountData = () =>
	call<{ success: true }>(
		'com.suibari.nagi.deleteAccountData',
		'/xrpc/com.suibari.nagi.deleteAccountData',
		{ method: 'POST' },
		'required',
	);
export const getLinkMetadata = (url: string, fallback = false) =>
	call<LinkMetadata>(
		'com.suibari.nagi.getLinkMetadata',
		`/xrpc/com.suibari.nagi.getLinkMetadata?url=${encodeURIComponent(url)}${fallback ? '&fallback=true' : ''}`,
		{},
		'required',
	);
export const getNewsSubmissionPreview = (url: string) =>
	call<NewsSubmissionPreview>(
		'com.suibari.nagi.getNewsSubmissionPreview',
		`/xrpc/com.suibari.nagi.getNewsSubmissionPreview?url=${encodeURIComponent(url)}`,
		{},
		'required',
	);
export const requestNewsReview = (subject: { uri: string; cid: string }) =>
	call<{ status: NewsSubmissionItem['status'] }>(
		'com.suibari.nagi.requestNewsReview',
		'/xrpc/com.suibari.nagi.requestNewsReview',
		{ method: 'POST', body: JSON.stringify({ subject }) },
		'required',
	);
export const getMyNewsSubmissions = (limit = 10) =>
	call<{ items: NewsSubmissionItem[] }>(
		'com.suibari.nagi.getMyNewsSubmissions',
		`/xrpc/com.suibari.nagi.getMyNewsSubmissions?limit=${limit}`,
		{},
		'required',
	);
export async function getLinkThumbnail(url: string): Promise<Blob> {
	const response = await request(
		`/xrpc/com.suibari.nagi.getLinkThumbnail?url=${encodeURIComponent(url)}`,
		{},
		'required',
	);
	if (!response.ok) throw new Error(`Thumbnail request failed (${response.status})`);
	return response.blob();
}
export async function prepareDeleteAccountData(): Promise<void> {
	if (!get(session)) throw new Error('Authentication required');
}
export { browserBase as APPVIEW_URL };

// 非公開データの保存先（PREF-04〜07）。AppView 側の契約は bsky-affirmative-bot の
// packages/nagi-lexicon（getPrivateSpaceStatus ほか）。どれも本人の分しか扱わない。
export const getPrivateSpaceStatus = (oauthSession?: OAuthSession) =>
	call<PrivateSpaceStatus>(
		'com.suibari.nagi.getPrivateSpaceStatus',
		'/xrpc/com.suibari.nagi.getPrivateSpaceStatus',
		{},
		'required',
		oauthSession,
	);
export const beginPrivateSpaceMigration = (space: string, oauthSession?: OAuthSession) =>
	call<PrivateSpaceStatus>(
		'com.suibari.nagi.beginPrivateSpaceMigration',
		'/xrpc/com.suibari.nagi.beginPrivateSpaceMigration',
		{ method: 'POST', body: JSON.stringify({ space }) },
		'required',
		oauthSession,
	);
export const abortPrivateSpaceMigration = (oauthSession?: OAuthSession) =>
	call<PrivateSpaceStatus>(
		'com.suibari.nagi.abortPrivateSpaceMigration',
		'/xrpc/com.suibari.nagi.abortPrivateSpaceMigration',
		{ method: 'POST', body: JSON.stringify({}) },
		'required',
		oauthSession,
	);
/** scope: settings は、移行済みの人の機能のスイッチだけ（PREF-12）。 */
export type PrivateDataScope = 'all' | 'settings';
export const exportPrivateData = (oauthSession?: OAuthSession, scope: PrivateDataScope = 'all') =>
	call<{ records: PrivateRecordWrite[] }>(
		'com.suibari.nagi.exportPrivateData',
		`/xrpc/com.suibari.nagi.exportPrivateData${scope === 'all' ? '' : `?scope=${scope}`}`,
		{},
		'required',
		oauthSession,
	);
export const completePrivateSpaceMigration = (
	delegationToken: string,
	oauthSession?: OAuthSession,
	scope: PrivateDataScope = 'all',
) =>
	call<PrivateSpaceStatus & { mismatched: number }>(
		'com.suibari.nagi.completePrivateSpaceMigration',
		'/xrpc/com.suibari.nagi.completePrivateSpaceMigration',
		{
			method: 'POST',
			body: JSON.stringify(scope === 'all' ? { delegationToken } : { delegationToken, scope }),
		},
		'required',
		oauthSession,
	);
export const syncPrivateSpace = (delegationToken: string, oauthSession?: OAuthSession) =>
	call<PrivateSpaceStatus & { outcome: string }>(
		'com.suibari.nagi.syncPrivateSpace',
		'/xrpc/com.suibari.nagi.syncPrivateSpace',
		{ method: 'POST', body: JSON.stringify({ delegationToken }) },
		'required',
		oauthSession,
	);

type PrivateWrites = typeof import('$lib/private-space/writes');
const loadPrivateWrites = (): Promise<PrivateWrites> => import('$lib/private-space/writes');

/**
 * 非公開データの書き込みの振り分け（PREF-07）。保存先が自分の PDS なら space へ書き、
 * そうでなければ従来どおり AppView へ書く。別の端末で移行されていて AppView が 409 を返したら、
 * 保存先を読み直して space へ書き直す。423（移行中）はそのまま呼び出し側へ返す。
 */
async function routePrivate<T>(
	viaAppview: () => Promise<T>,
	viaSpace: (writes: PrivateWrites, current: OAuthSession) => Promise<T>,
): Promise<T> {
	const current = get(session);
	async function writeToSpace(owner: OAuthSession) {
		const writes = await loadPrivateWrites();
		if (get(session) !== owner) throw new Error('OAuth session changed');
		return viaSpace(writes, owner);
	}
	if (current && privateStorage.isSpace(current.did)) return writeToSpace(current);
	try {
		return await viaAppview();
	} catch (error) {
		if (
			error instanceof ApiRequestError &&
			error.status === 409 &&
			error.code === 'moved_to_private_space'
		) {
			const { refreshPrivateStorage } = await import('$lib/private-space/controller');
			if (!current || get(session) !== current) throw error;
			await refreshPrivateStorage();
			if (get(session) === current && privateStorage.isSpace(current.did))
				return writeToSpace(current);
		}
		throw error;
	}
}

export const setMute = (subjectType: MuteSubjectType, subject: string, muted: boolean) =>
	routePrivate(
		() => appviewSetMute(subjectType, subject, muted),
		(w, current) => w.setMute(current, subjectType, subject, muted),
	);
export const setPrivateListMember = (memberDid: string, included: boolean) =>
	routePrivate(
		() => appviewSetPrivateListMember(memberDid, included),
		(w, current) => w.setPrivateListMember(current, memberDid, included),
	);
export const getBookmarkFolders = (lang: 'ja' | 'en') =>
	routePrivate(
		() => appviewGetBookmarkFolders(lang),
		(w, current) => w.getBookmarkFolders(current, lang),
	);
export const putBookmarkFolder = (input: { id?: string; name: string; lang: 'ja' | 'en' }) =>
	routePrivate(
		() => appviewPutBookmarkFolder(input),
		(w, current) => w.putBookmarkFolder(current, input),
	);
export const deleteBookmarkFolder = (id: string) =>
	routePrivate(
		() => appviewDeleteBookmarkFolder(id),
		(w, current) => w.deleteBookmarkFolder(current, id),
	);
export const putBookmark = (folderId: string, subjectUri: string) =>
	routePrivate(
		() => appviewPutBookmark(folderId, subjectUri),
		(w, current) => w.putBookmark(current, folderId, subjectUri),
	);
export const deleteBookmark = (subjectUri: string) =>
	routePrivate(
		() => appviewDeleteBookmark(subjectUri),
		(w, current) => w.deleteBookmark(current, subjectUri),
	);
export const putPreferences = (input: PutPreferencesInput) =>
	routePrivate(
		() => appviewPutPreferences(input),
		(w, current) => w.putPreferences(current, input),
	);
export const putDraft = (input: Parameters<typeof appviewPutDraft>[0]) =>
	routePrivate(
		() => appviewPutDraft(input),
		(w, current) => w.putDraft(current, input),
	);
export const deleteDraft = (id: string) =>
	routePrivate(
		() => appviewDeleteDraft(id),
		(w, current) => w.deleteDraft(current, id),
	);
