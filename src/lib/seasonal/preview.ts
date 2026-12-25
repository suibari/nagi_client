/**
 * 季節イベントの公開前プレビュー（SEASON-28）。運営者かどうかはサーバーが決めるので、
 * クライアントは ?preview=1 を取得 API へ渡し、応答の preview: true だけを見て切り替える。
 */

/** ページの URL が ?preview=1 を付けて開かれたか。 */
export const seasonPreviewRequested = (url: URL): boolean =>
	url.searchParams.get('preview') === '1';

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
