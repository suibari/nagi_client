import { absolute, localizedSeo, type PageSeo } from '$lib/seo/seo';

export const ssr = true;
export const prerender = true;

export const load = (): { seo: PageSeo } => ({
	seo: localizedSeo({
		title: { key: 'seoFeedTitle' },
		description: { key: 'seoFeedDescription' },
		canonical: absolute('/feed'),
		// 中身はその時々のタイムラインで、プリレンダ HTML には見出ししか残らない。
		// 空に近いページを索引に載せないよう noindex にし、sitemap にも入れない。
		robots: 'noindex,follow',
	}),
});
