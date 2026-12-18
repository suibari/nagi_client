import { expect, test, type Page } from '@playwright/test';

// I18N-05・BLOG-06 訳文へのカスタム絵文字とメンションの当て直し。
const encoder = new TextEncoder();
const bytes = (value: string) => encoder.encode(value).length;
const emojiFeatures = (name: string) => [
	{
		$type: 'com.suibari.nagi.richtext#bluemoji',
		ref: { uri: `at://did:plc:emoji-maker/blue.moji.collection.item/${name}`, cid: `bafy-${name}` },
		did: 'did:plc:emoji-maker',
		name: `:${name}:`,
		mediaType: 'image/png',
	},
];
const facetAt = (text: string, token: string, features: unknown[]) => {
	const byteStart = bytes(text.slice(0, text.indexOf(token)));
	return { index: { byteStart, byteEnd: byteStart + bytes(token) }, features };
};

const translations: Record<string, string> = {
	emoji:
		'@alice.nagi.example, I made the :neko: and :usagi: emoji! The :neko: written as text stays as is.',
	article: '# A walk in the park\n\nToday I went to the park with :usagi: and :neko:.',
	blog: '# A walk in the park\n\nToday I went to the park with :usagi: and @alice.nagi.example. The :neko: here is just text.',
};

async function mock(page: Page) {
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', 'en');
		localStorage.setItem('nagi-translation-language', 'en');
	});
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="64" cy="64" r="60" fill="#f6a"/></svg>',
		}),
	);
	await page.route('**/xrpc/com.suibari.nagi.translatePosts', async (route) => {
		const { uris } = route.request().postDataJSON() as { uris: string[] };
		route.fulfill({
			json: {
				translations: uris.map((uri) => ({
					uri,
					text: translations[uri.split('/').pop()!] ?? '',
				})),
				failures: [],
			},
		});
	});
}

test('投稿の訳文で、facet の付いていた絵文字とメンションだけを当て直す', async ({ page }) => {
	await mock(page);
	await page.goto('/dev/e2e/translation-facets');
	const emoji = page.getByTestId('emoji').locator('.translated');
	await expect(emoji).toContainText('I made the');
	await expect(emoji.locator('img')).toHaveCount(2);
	await expect(emoji.locator('img').first()).toHaveAttribute('alt', /neko/);
	await expect(emoji.locator('img').nth(1)).toHaveAttribute('alt', /usagi/);
	// 原文で文字だった2つ目の :neko: は文字のまま。
	await expect(emoji).toContainText('The :neko: written as text');
	await expect(emoji.getByRole('link', { name: '@alice.nagi.example' })).toHaveAttribute(
		'href',
		/\/profile\/did%3Aplc%3Aalice$/,
	);

	const article = page.getByTestId('article').locator('.translated');
	await expect(article).toContainText('went to the park');
	await expect(article.locator('img')).toHaveCount(2);
});

test('ブログ記事の訳文でも絵文字とメンションを当て直す', async ({ page }) => {
	await mock(page);
	const author = {
		did: 'did:plc:translation-blog',
		handle: 'writer.nagi.example',
		displayName: '書く人',
	};
	const text =
		'# 公園の散歩\n\n今日は :usagi: と @alice.nagi.example で公園へ行きました。ここの :neko: はただの文字です。';
	const article = {
		uri: `at://${author.did}/com.suibari.nagi.post/blog`,
		cid: 'bafy-blog',
		author,
		text,
		langs: ['ja'],
		facets: [
			facetAt(text, ':usagi:', emojiFeatures('usagi')),
			facetAt(text, '@alice.nagi.example', [
				{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:alice' },
			]),
		],
		article: true,
		createdAt: '2026-12-18T05:25:00.000Z',
		indexedAt: '2026-12-18T05:25:00.000Z',
		reactions: [],
		isBot: false,
		isAffirmation: false,
	};
	await page.route('**/xrpc/com.suibari.nagi.listIndexableBlogs**', (route) =>
		route.fulfill({ json: { hasMore: false, items: [{ ...article, tags: ['テスト'] }] } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.getThread?*', (route) =>
		route.fulfill({ json: { thread: { post: article, replies: [] } } }),
	);
	await page.route('**/xrpc/com.atproto.repo.getRecord**', (route) =>
		route.fulfill({ status: 404, json: { error: 'RecordNotFound' } }),
	);
	await page.goto('/blog');
	await page.locator('[data-post-uri$="/blog"]').getByRole('link').first().click();
	await expect(page).toHaveURL(new RegExp(`/blog/${author.did}/blog$`));

	const body = page.locator('.blog-body');
	await expect(body).toContainText('Today I went to the park');
	await expect(body.locator('img')).toHaveCount(1);
	await expect(body.locator('img')).toHaveAttribute('alt', /usagi/);
	await expect(body).toContainText('The :neko: here is just text.');
	await expect(body.getByRole('link', { name: '@alice.nagi.example' })).toBeVisible();
});
