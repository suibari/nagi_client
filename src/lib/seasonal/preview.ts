/**
 * 季節イベントの公開前プレビュー（SEASON-28）。運営者かどうかはサーバーが決めるので、
 * クライアントは ?preview=1 を取得 API へ渡し、応答の preview: true だけを見て切り替える。
 */

/** ページの URL が ?preview=1 を付けて開かれたか。 */
export const seasonPreviewRequested = (url: URL): boolean =>
	url.searchParams.get('preview') === '1';

/** ?preview=1&refresh=1 で開かれたか。ふりかえりの仮生成を作り直す（最初の取得の1回だけ送る）。 */
export const seasonPreviewRefreshRequested = (url: URL): boolean =>
	seasonPreviewRequested(url) && url.searchParams.get('refresh') === '1';

/** refresh を取り除いた URL。再読み込みのたびに作り直さないよう、読んだらすぐ URL から消す。 */
export function withoutPreviewRefresh(url: URL): URL {
	const next = new URL(url);
	next.searchParams.delete('refresh');
	return next;
}

/** ふりかえりの仮生成の状態を聞き直す間隔。聞き直しでは作り直さない（サーバーは同じ生成を待つ）。 */
export const WRAPPED_PREVIEW_POLL_MS = 5_000;
/** これより長く書き終わらなければ聞き直しをやめる（サーバーも30分で失敗にする）。 */
export const WRAPPED_PREVIEW_POLL_LIMIT_MS = 35 * 60_000;

/** 仮生成が終わるのを待って聞き直すか。書けた・書けなかったら止める。 */
export const wrappedPreviewGenerating = (
	view: { preview?: boolean; previewGeneration?: { state: string } } | undefined,
): boolean => view?.preview === true && view.previewGeneration?.state === 'generating';

/** サーバーがプレビューとして返した応答か。 */
export const isSeasonPreview = (view: { preview?: boolean } | undefined): boolean =>
	view?.preview === true;

/**
 * 初凪のプレビューを頼む年。JST の12月だけ翌年の回を頼む。それ以外の月は
 * サーバーもプレビューを開かないので頼まない。
 */
export function hatsunagiPreviewYear(now = Date.now()): number | undefined {
	const date = new Date(now + 9 * 60 * 60_000);
	return date.getUTCMonth() === 11 ? date.getUTCFullYear() + 1 : undefined;
}

/** 仮生成の日時の表示（日本時間）。読めない値なら空文字。 */
export function formatPreviewGeneratedAt(
	iso: string | undefined,
	locale: 'ja-JP' | 'en-US',
): string {
	const time = iso ? Date.parse(iso) : Number.NaN;
	if (Number.isNaN(time)) return '';
	return new Intl.DateTimeFormat(locale, {
		timeZone: 'Asia/Tokyo',
		dateStyle: 'medium',
		timeStyle: 'short',
	}).format(time);
}
