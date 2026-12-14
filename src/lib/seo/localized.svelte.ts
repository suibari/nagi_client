import { en } from '$lib/i18n/en';
import { ja } from '$lib/i18n/ja';
import { i18n } from '$lib/i18n/i18n.svelte';
import { seoMessageText, type PageSeo, type SeoMessage } from './seo';

type SeoOverride = { path: string; title?: SeoMessage; description?: string };

/**
 * load() が返した seo を、表示後に取り直した内容で差し替える（ニュースの個別ページを
 * 表示言語で取り直したときなど）。別のページへ移ったら使わないよう path で縛る。
 */
let override = $state<SeoOverride | null>(null);

export const seoOverride = {
	set(value: SeoOverride) {
		override = value;
	},
	clear(path: string) {
		if (override?.path === path) override = null;
	},
};

/** 表示言語に合わせた title・description（I18N-06）。日本語では load() の値をそのまま使う。 */
export function localizedSeoView(
	seo: PageSeo,
	path: string,
): { title: string; description: string } {
	const current = override?.path === path ? override : null;
	const titleMessage = current?.title ?? seo.messages?.title;
	const description = current?.description ?? seo.description;
	if (i18n.locale === 'ja')
		return {
			title: current?.title ? seoMessageText(current.title, ja) : seo.title,
			description,
		};
	return {
		title: titleMessage ? seoMessageText(titleMessage, en) : seo.title,
		description:
			!current?.description && seo.messages?.description
				? seoMessageText(seo.messages.description, en)
				: description,
	};
}
