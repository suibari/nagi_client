import { describe, expect, it } from 'vitest';
import type { BlogDirectoryItem } from './directory';
import {
	blogArticleLinks,
	blogAuthors,
	blogFilterHref,
	blogResultsHref,
	blogShelves,
	blogTagSummaries,
	filterBlogItems,
	listedBlogItems,
} from './shelves';

let seq = 0;
const item = (
	tags: string[],
	day: number,
	author = 'alice',
	extra: Partial<BlogDirectoryItem> = {},
): BlogDirectoryItem => ({
	uri: `at://did:plc:${author}/site.standard.document/${++seq}`,
	text: `# 記事${seq}`,
	title: `記事${seq}`,
	description: '',
	createdAt: `2026-11-${String(day).padStart(2, '0')}T00:00:00.000Z`,
	indexedAt: `2026-11-${String(day).padStart(2, '0')}T00:00:01.000Z`,
	author: { did: `did:plc:${author}`, handle: `${author}.test`, displayName: author },
	tags,
	...extra,
});

describe('blog shelves', () => {
	it('drops articles without tags from the listing', () => {
		const tagged = item(['日記'], 1);
		expect(listedBlogItems([tagged, item([], 2)])).toEqual([tagged]);
	});

	it('makes shelves only from tags used by three or more articles', () => {
		const items = [
			item(['プロセカ'], 1),
			item(['プロセカ', '日記'], 2),
			item(['プロセカ'], 3),
			item(['日記'], 4),
			item(['ひとこと'], 5),
		];
		const shelves = blogShelves(items);
		expect(shelves.map((shelf) => [shelf.tag, shelf.count])).toEqual([['プロセカ', 3]]);
		expect(shelves[0].items.map((entry) => entry.createdAt.slice(8, 10))).toEqual([
			'03',
			'02',
			'01',
		]);
	});

	it('groups tags case-insensitively, keeps four newest and orders shelves by recency', () => {
		const items = [
			...[1, 2, 3, 4, 5].map((day) => item([day === 5 ? 'nagi' : 'Nagi'], day)),
			...[6, 7, 8].map((day) => item(['休職レポート'], day)),
		];
		const shelves = blogShelves(items);
		expect(shelves.map((shelf) => shelf.tag)).toEqual(['休職レポート', 'Nagi']);
		expect(shelves[1].count).toBe(5);
		expect(shelves[1].items).toHaveLength(4);
	});

	it('does not repeat an article already shown on an earlier shelf', () => {
		const items = [
			item(['日記'], 1),
			item(['日記'], 2),
			item(['プロセカ', '日記'], 3),
			item(['プロセカ', '日記'], 4),
			item(['プロセカ', '日記'], 5),
			item(['プロセカ', '日記'], 6),
			item(['プロセカ'], 7),
		];
		const shelves = blogShelves(items);
		expect(shelves.map((shelf) => [shelf.tag, shelf.count])).toEqual([
			['プロセカ', 5],
			['日記', 6],
		]);
		const days = (index: number) =>
			shelves[index].items.map((entry) => entry.createdAt.slice(8, 10));
		expect(days(0)).toEqual(['07', '06', '05', '04']);
		expect(days(1)).toEqual(['03', '02', '01']);
	});

	it('hides a shelf left empty after removing duplicates', () => {
		const items = [1, 2, 3].map((day) => item(['プロセカ', '日記'], day));
		const shelves = blogShelves(items);
		expect(shelves).toHaveLength(1);
		expect(shelves[0].items).toHaveLength(3);
		expect(shelves[0].count).toBe(3);
		// 「もっと見る」先の絞り込みは重複を除かない。
		expect(filterBlogItems(items, { tag: 'プロセカ' })).toHaveLength(3);
		expect(filterBlogItems(items, { tag: '日記' })).toHaveLength(3);
	});

	it('counts tags among tagged articles and authors among all articles', () => {
		const items = [
			item(['a'], 1, 'bob'),
			item(['a', 'b'], 2),
			item(['b'], 3),
			item([], 4, 'carol'),
		];
		expect(blogTagSummaries(items).map((tag) => [tag.tag, tag.count])).toEqual([
			['a', 2],
			['b', 2],
		]);
		expect(blogAuthors(items).map((entry) => [entry.author.did, entry.count])).toEqual([
			['did:plc:alice', 2],
			['did:plc:bob', 1],
			['did:plc:carol', 1],
		]);
	});

	it('filters by tag and author together', () => {
		const match = item(['Diary'], 1, 'bob');
		const items = [match, item(['diary'], 2), item(['other'], 3, 'bob'), item([], 4, 'bob')];
		expect(filterBlogItems(items, { tag: '#diary', author: 'did:plc:bob' })).toEqual([match]);
		expect(filterBlogItems(items, { author: 'did:plc:bob' })).toHaveLength(3);
		expect(filterBlogItems(items, {})).toHaveLength(3);
	});

	it('lists an author whose articles are all untagged and shows them when filtered', () => {
		const older = item([], 1, 'dave');
		const newer = item([], 2, 'dave');
		const items = [older, item(['a'], 3), newer];
		const dave = blogAuthors(items).find((entry) => entry.author.did === 'did:plc:dave');
		expect(dave?.count).toBe(2);
		expect(filterBlogItems(items, { author: 'did:plc:dave' })).toEqual([newer, older]);
		expect(filterBlogItems(items, { tag: 'a', author: 'did:plc:dave' })).toEqual([]);
		expect(filterBlogItems(items, {})).toHaveLength(1);
	});

	it('keeps the other filter in links and drops empty values', () => {
		expect(blogFilterHref({ tag: '日記' }, { author: 'did:plc:a' })).toBe(
			'/blog?tag=%E6%97%A5%E8%A8%98&author=did%3Aplc%3Aa',
		);
		expect(blogFilterHref({ tag: 'x', author: 'did:plc:a' }, { tag: '' })).toBe(
			'/blog?author=did%3Aplc%3Aa',
		);
		expect(blogFilterHref({}, {})).toBe('/blog');
		expect(blogResultsHref({ author: 'did:plc:a' })).toBe('/blog?author=did%3Aplc%3Aa#blog-latest');
	});
});

describe('blog article links', () => {
	it('prefers a shelf tag, links neighbours by date and lists related articles', () => {
		const series = [1, 2, 3, 4, 5, 6].map((day) => item(['ひとこと', 'プロセカ'], day));
		const lone = item(['ひとこと'], 7);
		const other = item(['Nagi'], 8);
		const byBob = item(['プロセカ'], 9, 'bob');
		const current = series[2];
		const links = blogArticleLinks([...series, lone, other, byBob], {
			uri: current.uri,
			createdAt: current.createdAt,
			authorDid: 'did:plc:alice',
			tags: ['#ひとこと', 'プロセカ'],
		});
		// ひとこと も7件で棚になるが、記事の並び順で先に来る棚タグを選ぶ。
		expect(links.tag).toBe('ひとこと');
		expect(links.previous?.uri).toBe(series[1].uri);
		expect(links.next?.uri).toBe(series[3].uri);
		expect(links.sameTag.map((entry) => entry.uri)).toEqual([
			lone.uri,
			series[5].uri,
			series[4].uri,
		]);
		// 前後と同じテーマで出した記事は同じ著者の欄に繰り返さない。
		expect(links.sameAuthor.map((entry) => entry.uri)).toEqual([other.uri, series[0].uri]);
		expect(links.sameTag[0]).not.toHaveProperty('text');
	});

	it('falls back to the first tag when none makes a shelf', () => {
		const a = item(['旅'], 1);
		const b = item(['旅', '海'], 2);
		const links = blogArticleLinks([a, b], {
			uri: b.uri,
			createdAt: b.createdAt,
			authorDid: 'did:plc:alice',
			tags: ['海', '旅'],
		});
		expect(links.tag).toBe('海');
		expect(links.previous).toBeUndefined();
		expect(links.sameTag).toEqual([]);
		expect(links.sameAuthor.map((entry) => entry.uri)).toEqual([a.uri]);
	});

	it('has no theme links for an untagged article', () => {
		const links = blogArticleLinks([item(['旅'], 1)], {
			uri: 'at://did:plc:alice/site.standard.document/x',
			createdAt: '2026-11-05T00:00:00.000Z',
			authorDid: 'did:plc:alice',
			tags: [],
		});
		expect(links.tag).toBeUndefined();
		expect(links.sameAuthor).toHaveLength(1);
	});
});
