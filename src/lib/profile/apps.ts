import { APPVIEW_URL } from '$lib/api/appview';
import type { LocalizedText, ProfileAppView } from '$lib/api/types';
import { i18n } from '$lib/i18n/i18n.svelte';

/** AppView が両方の言語で返した文言から、表示言語のものを選ぶ（API-27）。 */
export const localText = (text: LocalizedText): string =>
	typeof text === 'string' ? text : text[i18n.locale === 'ja' ? 'ja' : 'en'];

/** 開いてよいリンクだけを返す。https 以外は undefined にして、ただの文字として描く。 */
export const appLink = (url: string | undefined): string | undefined =>
	url && URL.canParse(url) && new URL(url).protocol === 'https:' ? url : undefined;

/** AppView の配るアイコン・画像は、origin を省いた相対パスで届く。 */
export const appImage = (url: string): string => (url.startsWith('/') ? APPVIEW_URL + url : url);

type WidgetSize = 'small' | 'medium' | 'wide';
/** 専用の見た目と、中身があるときの大きさ（PROFILE-19）。見た目の本体は ProfileAppWidget の CSS。 */
const LOOKS = new Map<string | undefined, WidgetSize>([
	['paper', 'wide'],
	['letter', 'wide'],
	['quest', 'small'],
	['record', 'small'],
	['cards', 'medium'],
	['scoreboard', 'wide'],
	['stickers', 'small'],
]);

/** 知らない見た目は標準にする（API-27）。 */
export const widgetStyle = ({ look, content }: Pick<ProfileAppView, 'look' | 'content'>) => ({
	look: LOOKS.has(look) ? look! : 'plain',
	size: content ? (LOOKS.get(look) ?? 'medium') : 'small',
});
