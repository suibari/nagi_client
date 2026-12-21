import { i18n } from '$lib/i18n/i18n.svelte';

/** 表示言語に合ったステータスページ（UI-27）。末尾の / が無いとリダイレクトになる。 */
export const serviceStatusUrl = (): string =>
	i18n.locale === 'ja' ? 'https://bot-tan.com/status/' : 'https://bot-tan.com/en/status/';
