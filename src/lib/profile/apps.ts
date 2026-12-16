import { APPVIEW_URL } from '$lib/api/appview';
import type { LocalizedText } from '$lib/api/types';
import { i18n } from '$lib/i18n/i18n.svelte';

/** AppView が両方の言語で返した文言から、表示言語のものを選ぶ（API-27）。 */
export const localText = (text: LocalizedText): string =>
	typeof text === 'string' ? text : text[i18n.locale === 'ja' ? 'ja' : 'en'];

/** 開いてよいリンクだけを返す。https 以外は undefined にして、ただの文字として描く。 */
export const appLink = (url: string | undefined): string | undefined =>
	url && URL.canParse(url) && new URL(url).protocol === 'https:' ? url : undefined;

/** AppView の配るアイコン・画像は、origin を省いた相対パスで届く。 */
export const appImage = (url: string): string => (url.startsWith('/') ? APPVIEW_URL + url : url);
