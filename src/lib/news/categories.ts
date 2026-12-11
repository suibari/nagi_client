import { m } from '$lib/i18n/i18n.svelte';

export type NewsCategoryId =
	'all' | 'entertainment' | 'animals' | 'food' | 'travel' | 'sports' | 'technology';

export type NewsCategory = {
	id: NewsCategoryId;
	/** 一覧のカテゴリタブが searchNews に渡す語。「すべて」は検索しない。 */
	query?: string;
	label: () => string;
};

export const newsCategories: NewsCategory[] = [
	{ id: 'all', label: () => m.newsCategoryAll() },
	{ id: 'entertainment', query: 'エンタメ', label: () => m.newsCategoryEntertainment() },
	{ id: 'animals', query: '動物', label: () => m.newsCategoryAnimals() },
	{ id: 'food', query: '料理', label: () => m.newsCategoryFood() },
	{ id: 'travel', query: '旅行', label: () => m.newsCategoryTravel() },
	{ id: 'sports', query: 'スポーツ', label: () => m.newsCategorySports() },
	{ id: 'technology', query: 'テクノロジー', label: () => m.newsCategoryTechnology() },
];

/** 知らない値（古いリンクの `recommended` など）は「すべて」として扱う。 */
export const newsCategoryById = (id: string | null | undefined): NewsCategory =>
	newsCategories.find((category) => category.id === id) ?? newsCategories[0];
