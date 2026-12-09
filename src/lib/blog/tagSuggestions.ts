import type { BlogDirectoryItem } from './directory';
import { blogTagKey, blogTagSummaries, SHELF_MIN_POSTS } from './shelves';

/** 入力前の候補と入力中の候補の上限（BLOG-07）。 */
export const TAG_SUGGESTION_LIMIT = 10;

export type BlogTagSuggestions = { own: string[]; popular: string[] };

type TagSource = Pick<BlogDirectoryItem, 'author' | 'tags' | 'createdAt'>;

/** 本人の記事のタグを、使った記事の多い順（同数なら最近使った順）に。表記は最も多く使ったもの。 */
function ownTags(items: TagSource[], did: string | undefined): string[] {
	if (!did) return [];
	return blogTagSummaries(items.filter((item) => item.author.did === did) as BlogDirectoryItem[])
		.sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest))
		.map((summary) => summary.tag);
}

function allTags(items: TagSource[]) {
	return blogTagSummaries(items as BlogDirectoryItem[]).sort(
		(a, b) => b.count - a.count || b.latest.localeCompare(a.latest),
	);
}

/**
 * 入力前に出す候補。本人のタグを先に、続けて棚の条件（3件以上）を満たすタグを記事数の多い順に、
 * 付け済みのタグを除いて合わせて上限まで。
 */
export function blogTagSuggestions(
	items: TagSource[],
	did: string | undefined,
	selected: readonly string[],
): BlogTagSuggestions {
	const used = new Set(selected.map(blogTagKey));
	const own: string[] = [];
	for (const tag of ownTags(items, did)) {
		if (own.length >= TAG_SUGGESTION_LIMIT) break;
		if (used.has(blogTagKey(tag))) continue;
		used.add(blogTagKey(tag));
		own.push(tag);
	}
	const popular: string[] = [];
	for (const summary of allTags(items)) {
		if (own.length + popular.length >= TAG_SUGGESTION_LIMIT) break;
		if (summary.count < SHELF_MIN_POSTS || used.has(summary.key)) continue;
		used.add(summary.key);
		popular.push(summary.tag);
	}
	return { own, popular };
}

/**
 * 入力中の候補。打ちかけを含む既存タグを、前方一致を先に、本人のタグ・記事数の多いタグの順で。
 * 付け済みのタグは出さない。
 */
export function matchingBlogTags(
	items: TagSource[],
	did: string | undefined,
	selected: readonly string[],
	draft: string,
): string[] {
	const needle = blogTagKey(draft);
	if (!needle) return [];
	const used = new Set(selected.map(blogTagKey));
	const ordered = [...ownTags(items, did), ...allTags(items).map((summary) => summary.tag)];
	const seen = new Set<string>();
	const prefix: string[] = [];
	const inner: string[] = [];
	for (const tag of ordered) {
		const key = blogTagKey(tag);
		if (seen.has(key)) continue;
		seen.add(key);
		if (used.has(key)) continue;
		if (key.startsWith(needle)) prefix.push(tag);
		else if (key.includes(needle)) inner.push(tag);
	}
	return [...prefix, ...inner].slice(0, TAG_SUGGESTION_LIMIT);
}
