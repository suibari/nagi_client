import { describe, expect, it } from 'vitest';
import type { BlogDirectoryItem } from './directory';
import { blogTagSuggestions, matchingBlogTags, TAG_SUGGESTION_LIMIT } from './tagSuggestions';

const item = (tags: string[], day: number, author = 'alice') => ({
	createdAt: `2026-11-${String(day).padStart(2, '0')}T00:00:00.000Z`,
	author: { did: `did:plc:${author}`, handle: `${author}.test` } as BlogDirectoryItem['author'],
	tags,
});

describe('blogTagSuggestions', () => {
	it('本人のタグを先に、続けて3件以上の記事に付いたタグを記事数の多い順に出す', () => {
		const items = [
			item(['日記'], 1),
			item(['日記', 'Svelte'], 2),
			item(['読書'], 3),
			item(['料理'], 4, 'bob'),
			item(['料理'], 5, 'bob'),
			item(['料理'], 6, 'carol'),
			item(['旅行'], 7, 'bob'),
			item(['旅行'], 8, 'carol'),
			item(['旅行'], 9, 'dave'),
			item(['旅行'], 10, 'dave'),
			item(['ひとこと'], 11, 'bob'),
			item(['ひとこと'], 12, 'carol'),
		];
		expect(blogTagSuggestions(items, 'did:plc:alice', [])).toEqual({
			own: ['日記', '読書', 'Svelte'],
			popular: ['旅行', '料理'],
		});
	});

	it('付け済みのタグと、本人のタグと重なるタグは出さない（大文字小文字を区別しない）', () => {
		const items = [
			item(['nagi'], 1),
			item(['Nagi'], 2, 'bob'),
			item(['Nagi'], 3, 'bob'),
			item(['料理'], 4, 'bob'),
			item(['料理'], 5, 'bob'),
			item(['料理'], 6, 'bob'),
		];
		expect(blogTagSuggestions(items, 'did:plc:alice', ['料理'])).toEqual({
			own: ['nagi'],
			popular: [],
		});
		expect(blogTagSuggestions(items, 'did:plc:alice', ['NAGI']).own).toEqual([]);
	});

	it('合わせて上限までにする', () => {
		const items = Array.from({ length: 8 }, (_, index) => item([`自分${index}`], index + 1));
		for (let tag = 0; tag < 5; tag++)
			for (let day = 0; day < 3; day++) items.push(item([`人気${tag}`], 20 + day, 'bob'));
		const result = blogTagSuggestions(items, 'did:plc:alice', []);
		expect(result.own).toHaveLength(8);
		expect(result.own.length + result.popular.length).toBe(TAG_SUGGESTION_LIMIT);
	});

	it('ログインしていなければ本人のタグは出さない', () => {
		expect(blogTagSuggestions([item(['日記'], 1)], undefined, []).own).toEqual([]);
	});
});

describe('matchingBlogTags', () => {
	const items = [
		item(['ゲーム日記'], 1),
		item(['日記'], 2, 'bob'),
		item(['日常'], 3, 'bob'),
		item(['日常'], 4, 'carol'),
		item(['Svelte'], 5, 'bob'),
	];

	it('前方一致を先に、続けて途中一致を出す。2件以下のタグも候補にする', () => {
		expect(matchingBlogTags(items, 'did:plc:alice', [], '日')).toEqual([
			'日常',
			'日記',
			'ゲーム日記',
		]);
	});

	it('大文字小文字と先頭の#を区別せず、付け済みのタグは除く', () => {
		expect(matchingBlogTags(items, 'did:plc:alice', [], '#sv')).toEqual(['Svelte']);
		expect(matchingBlogTags(items, 'did:plc:alice', ['日常'], '日')).toEqual([
			'日記',
			'ゲーム日記',
		]);
	});

	it('打ちかけが空なら出さない', () => {
		expect(matchingBlogTags(items, 'did:plc:alice', [], '  ')).toEqual([]);
	});
});
