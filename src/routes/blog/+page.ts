import { browser } from '$app/environment';
import { buildBlogDirectoryItem, fetchPublicBlogDirectory } from '$lib/blog/directory';
import { fetchIndexableBlogs } from '$lib/blog/indexable';
import { listedBlogItems } from '$lib/blog/shelves';
import { absolute, localizedSeo, type PageSeo } from '$lib/seo/seo';
import type { BlogDirectoryItem } from '$lib/blog/directory';

export const ssr = true;
export const prerender = true;

export const load = async (): Promise<{ seed: BlogDirectoryItem[]; seo: PageSeo }> => {
	// プリレンダでは document まで読んで、タグの無い記事を除いた棚と一覧を HTML に残す。
	// ブラウザ内の遷移では待たせず、AppView の項目だけで出して hydration 後に補う。
	const seed = browser
		? (await fetchIndexableBlogs()).map((post) => buildBlogDirectoryItem(post))
		: await fetchPublicBlogDirectory();
	return {
		seed,
		seo: localizedSeo({
			title: { key: 'seoBlogTitle' },
			description: { key: 'seoBlogDescription' },
			canonical: absolute('/blog'),
			...((browser ? seed : listedBlogItems(seed)).length
				? {}
				: { robots: 'noindex,follow' as const }),
		}),
	};
};
