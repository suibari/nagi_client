import { ja, type Messages } from '$lib/i18n/ja';

/** 正規URLの基点。canonical と sitemap が同じ綴りを使うための唯一の出どころ。 */
export const SITE_ORIGIN = 'https://nagi.suibari.com';

/**
 * ページ単位の検索向けメタデータ。ルートの `load()` が返し、`+layout.svelte` が読む。
 * これを返すこと自体が索引許可の合図で、返さないページには layout が `noindex` を出す（SEO-01）。
 */
export type PageSeo = {
	title: string;
	description: string;
	/** 絶対URL。重複URLを1本へ寄せるため、必ず正規の綴りを入れる。`absolute()` を使う。 */
	canonical: string;
	/**
	 * 既定は index,follow。canonical は出したいが索引はさせたくないページ
	 * （ページ送りの2ページ目など）でだけ指定する。
	 */
	robots?: 'index,follow' | 'noindex,follow';
	/**
	 * title・description を作った辞書のキー。プリレンダでは関数を直列化できないのでキーで持ち、
	 * layout が表示言語の辞書から引き直す（I18N-06）。
	 */
	messages?: { title?: SeoMessage; description?: SeoMessage };
};

type SeoMessageKey = {
	[K in keyof Messages]: Messages[K] extends string | ((p: { title: string }) => string)
		? K
		: never;
}[keyof Messages];
export type SeoMessage = { key: SeoMessageKey; values?: { title: string } };

/** 辞書のキーで書く PageSeo。日本語の文言は静的HTML用に日本語辞書から作る。 */
export function localizedSeo(input: {
	title: SeoMessage;
	description: SeoMessage | string;
	canonical: string;
	robots?: PageSeo['robots'];
}): PageSeo {
	const description =
		typeof input.description === 'string'
			? { text: input.description, message: undefined }
			: { text: seoMessageText(input.description, ja), message: input.description };
	return {
		title: seoMessageText(input.title, ja),
		description: description.text,
		canonical: input.canonical,
		...(input.robots ? { robots: input.robots } : {}),
		messages: {
			title: input.title,
			...(description.message ? { description: description.message } : {}),
		},
	};
}

export function seoMessageText(message: SeoMessage, catalog: Messages): string {
	const value = catalog[message.key] as string | ((p: { title: string }) => string);
	return typeof value === 'function' ? value(message.values ?? { title: '' }) : value;
}

export const absolute = (path: string): string => new URL(path, SITE_ORIGIN).toString();
