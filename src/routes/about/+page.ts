import { absolute, localizedSeo, type PageSeo } from '$lib/seo/seo';

export const ssr = true;
export const prerender = true;

export const load = (): { seo: PageSeo } => ({
	seo: localizedSeo({
		title: { key: 'seoAboutTitle' },
		description: { key: 'seoAboutDescription' },
		canonical: absolute('/about'),
	}),
});
