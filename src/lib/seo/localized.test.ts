import { afterEach, describe, expect, it } from 'vitest';
import { clearLocalePreference, setLocalePreference } from '$lib/i18n/i18n.svelte';
import { localizedSeoView, seoOverride } from './localized.svelte';
import { absolute, localizedSeo } from './seo';

afterEach(() => {
	clearLocalePreference();
	seoOverride.clear('/news/x');
});

describe('公開ページのタイトルと説明（I18N-06）', () => {
	const seo = localizedSeo({
		title: { key: 'seoNewsTitle' },
		description: { key: 'seoNewsDescription' },
		canonical: absolute('/news'),
	});

	it('静的HTML用の値は日本語辞書から作る', () => {
		expect(seo.title).toBe('全肯定ニュース — 明るいニュースだけを毎日 | Nagi（ナギ）');
		expect(seo.description).toContain('全肯定botたん');
		expect(seo.canonical).toBe('https://nagi.suibari.com/news');
	});

	it('英語表示では英語辞書の文言に替える', () => {
		setLocalePreference('ja');
		expect(localizedSeoView(seo, '/news').title).toBe(seo.title);
		setLocalePreference('en');
		const view = localizedSeoView(seo, '/news');
		expect(view.title).toBe('Positive News — only bright news, every day | Nagi');
		expect(view.description).not.toMatch(/[぀-ヿ]/);
	});

	it('ブログ記事の見出しは訳さず、サイト名だけを替える', () => {
		const article = localizedSeo({
			title: { key: 'seoBlogArticleTitle', values: { title: '雪の日のこと' } },
			description: '本文の冒頭',
			canonical: absolute('/blog/x/y'),
		});
		expect(article.title).toBe('雪の日のこと | Nagi（ナギ）');
		setLocalePreference('en');
		expect(localizedSeoView(article, '/blog/x/y')).toEqual({
			title: '雪の日のこと | Nagi',
			description: '本文の冒頭',
		});
	});

	it('取り直した内容は同じページのときだけ使う', () => {
		const news = localizedSeo({
			title: { key: 'seoNewsArticleTitle', values: { title: '日本語の見出し' } },
			description: '日本語のひとこと',
			canonical: absolute('/news/x'),
		});
		setLocalePreference('en');
		seoOverride.set({
			path: '/news/x',
			title: { key: 'seoNewsArticleTitle', values: { title: 'English headline' } },
			description: 'A note from Bot-tan',
		});
		expect(localizedSeoView(news, '/news/x')).toEqual({
			title: 'English headline — Positive News | Nagi',
			description: 'A note from Bot-tan',
		});
		expect(localizedSeoView(news, '/news/y').title).toBe('日本語の見出し — Positive News | Nagi');
	});
});
