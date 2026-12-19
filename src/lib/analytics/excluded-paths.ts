/** パスワードを入れてもらう画面では解析を読み込まない（AUTH-16、add-account-move-in の D6）。 */
const ANALYTICS_FREE_PATHS = ['/move-in'];

export function isAnalyticsFreePath(pathname: string): boolean {
	return ANALYTICS_FREE_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
