import type { BlogDirectoryItem } from './directory';

/** 棚にするタグの下限件数（BLOG-08）。 */
export const SHELF_MIN_POSTS = 3;
export const SHELF_POSTS = 4;
export const RELATED_POSTS = 3;

export const blogTagKey = (tag: string) =>
	tag
		.trim()
		.replace(/^[#＃]+/, '')
		.toLocaleLowerCase();

const newestFirst = (a: BlogDirectoryItem, b: BlogDirectoryItem) =>
	b.createdAt.localeCompare(a.createdAt);

/** ブログ一覧に載せる記事。タグの無い記事は載せない。 */
export function listedBlogItems<T extends BlogDirectoryItem>(items: T[]): T[] {
	return items.filter((item) => item.tags.length > 0);
}

export type BlogTagSummary = { tag: string; key: string; count: number; latest: string };

/** 一覧に載る記事のタグと件数。表記は最も多く使われているもの（同数なら新しい記事のもの）。 */
export function blogTagSummaries(items: BlogDirectoryItem[]): BlogTagSummary[] {
	const byKey = new Map<string, BlogTagSummary & { spellings: Map<string, number> }>();
	for (const item of listedBlogItems(items).sort(newestFirst)) {
		for (const key of new Set(item.tags.map(blogTagKey))) {
			const tag = item.tags.find((value) => blogTagKey(value) === key) ?? key;
			const current = byKey.get(key);
			if (current) {
				current.count++;
				current.spellings.set(tag, (current.spellings.get(tag) ?? 0) + 1);
			} else
				byKey.set(key, {
					tag,
					key,
					count: 1,
					latest: item.createdAt,
					spellings: new Map([[tag, 1]]),
				});
		}
	}
	return [...byKey.values()]
		.map(({ spellings, ...summary }) => {
			let best = summary.tag;
			for (const [tag, count] of spellings) if (count > (spellings.get(best) ?? 0)) best = tag;
			return { ...summary, tag: best };
		})
		.sort((a, b) => a.tag.localeCompare(b.tag));
}

export type BlogShelf = BlogTagSummary & { items: BlogDirectoryItem[] };

/** 棚は表示順に埋め、先の棚に載った記事を後の棚に出さない。count はタグの総数のまま（BLOG-08）。 */
export function blogShelves(items: BlogDirectoryItem[]): BlogShelf[] {
	const listed = listedBlogItems(items).sort(newestFirst);
	const shown = new Set<string>();
	return blogTagSummaries(listed)
		.filter((summary) => summary.count >= SHELF_MIN_POSTS)
		.sort((a, b) => b.latest.localeCompare(a.latest) || b.count - a.count)
		.flatMap((summary) => {
			const shelfItems = listed
				.filter(
					(item) =>
						!shown.has(item.uri) && item.tags.some((tag) => blogTagKey(tag) === summary.key),
				)
				.slice(0, SHELF_POSTS);
			for (const item of shelfItems) shown.add(item.uri);
			return shelfItems.length ? [{ ...summary, items: shelfItems }] : [];
		});
}

export type BlogAuthorSummary = {
	author: BlogDirectoryItem['author'];
	count: number;
};

/** 著者と記事数。タグの無い記事も数える（BLOG-08）。 */
export function blogAuthors(items: BlogDirectoryItem[]): BlogAuthorSummary[] {
	const byDid = new Map<string, BlogAuthorSummary>();
	for (const item of [...items].sort(newestFirst)) {
		const current = byDid.get(item.author.did);
		if (current) current.count++;
		else byDid.set(item.author.did, { author: item.author, count: 1 });
	}
	return [...byDid.values()].sort(
		(a, b) =>
			b.count - a.count ||
			(a.author.displayName ?? a.author.handle).localeCompare(
				b.author.displayName ?? b.author.handle,
			),
	);
}

export type BlogFilter = { tag?: string; author?: string };

/** 著者だけで絞り込むときはタグの無い記事も含める（BLOG-08）。 */
export function filterBlogItems<T extends BlogDirectoryItem>(items: T[], filter: BlogFilter): T[] {
	const tag = filter.tag ? blogTagKey(filter.tag) : '';
	return (tag || !filter.author ? listedBlogItems(items) : items)
		.filter(
			(item) =>
				(!tag || item.tags.some((value) => blogTagKey(value) === tag)) &&
				(!filter.author || item.author.did === filter.author),
		)
		.sort(newestFirst);
}

/** 一覧のURL。今の条件に next を重ね、空の値は外す。 */
export function blogFilterHref(current: BlogFilter, next: BlogFilter): string {
	const merged = { ...current, ...next };
	const params = new URLSearchParams();
	if (merged.tag) params.set('tag', merged.tag);
	if (merged.author) params.set('author', merged.author);
	const query = params.toString();
	return query ? `/blog?${query}` : '/blog';
}

/** 一覧の「新着」の見出しのid。絞り込んだ結果の位置（BLOG-08）。 */
export const BLOG_LATEST_ID = 'blog-latest';

/** 一覧の外や棚から、絞り込んだ一覧の結果の位置へ移るURL。 */
export const blogResultsHref = (filter: BlogFilter) =>
	`${blogFilterHref({}, filter)}#${BLOG_LATEST_ID}`;

/** 記事末尾に出す分だけ。プリレンダのページデータに本文を載せないため。 */
export type BlogLinkItem = Pick<BlogDirectoryItem, 'uri' | 'title' | 'createdAt' | 'author'> & {
	headerImage?: string;
};

export type BlogArticleLinks = {
	/** 前後と同じテーマの基準にしたタグ。タグの無い記事には無い。 */
	tag?: string;
	previous?: BlogLinkItem;
	next?: BlogLinkItem;
	sameTag: BlogLinkItem[];
	sameAuthor: BlogLinkItem[];
};

const linkItem = (item: BlogDirectoryItem): BlogLinkItem => ({
	uri: item.uri,
	title: item.title,
	createdAt: item.createdAt,
	author: item.author,
	...(item.headerImage ? { headerImage: item.headerImage } : {}),
});

/**
 * 記事末尾の導線。基準タグは棚になるタグを記事の並び順で優先し、無ければ先頭のタグ。
 * 前は基準タグ内でひとつ古い記事、次はひとつ新しい記事。
 */
export function blogArticleLinks(
	items: BlogDirectoryItem[],
	article: { uri: string; createdAt: string; authorDid: string; tags: string[] },
): BlogArticleLinks {
	const listed = listedBlogItems(items).sort(newestFirst);
	const shelfKeys = new Set(
		blogTagSummaries(listed)
			.filter((summary) => summary.count >= SHELF_MIN_POSTS)
			.map((summary) => summary.key),
	);
	const tags = article.tags.map((tag) => tag.trim().replace(/^[#＃]+/, '')).filter(Boolean);
	const tag = tags.find((value) => shelfKeys.has(blogTagKey(value))) ?? tags[0];
	const byAuthor = (shown: Set<string | undefined>) =>
		listed
			.filter(
				(item) =>
					item.uri !== article.uri && item.author.did === article.authorDid && !shown.has(item.uri),
			)
			.slice(0, RELATED_POSTS)
			.map(linkItem);
	if (!tag) return { sameTag: [], sameAuthor: byAuthor(new Set()) };
	const key = blogTagKey(tag);
	// 一覧に記事自身がまだ無い（取り込み前など）ときも、作成日時で位置を決められる。
	const others = listed.filter(
		(item) => item.uri !== article.uri && item.tags.some((value) => blogTagKey(value) === key),
	);
	const next = [...others].reverse().find((item) => item.createdAt > article.createdAt);
	const previous = others.find((item) => item.createdAt < article.createdAt);
	const sameTag = others
		.filter((item) => item.uri !== previous?.uri && item.uri !== next?.uri)
		.slice(0, RELATED_POSTS);
	// 同じ著者の欄では、前後と同じテーマの欄に出した記事を繰り返さない。
	const sameAuthor = byAuthor(
		new Set([previous?.uri, next?.uri, ...sameTag.map((item) => item.uri)]),
	);
	return {
		tag,
		...(previous ? { previous: linkItem(previous) } : {}),
		...(next ? { next: linkItem(next) } : {}),
		sameTag: sameTag.map(linkItem),
		sameAuthor,
	};
}
