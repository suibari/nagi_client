import { expect, test, type Page } from '@playwright/test';

const did = 'did:plc:news-link-card';
const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';
const ARTICLE = 'https://example.test/story';
const EXISTING = { uri: 'at://did:plc:other/com.suibari.nagi.news/old', cid: 'cid-old' };

type Setup = {
	preview?: 'ok' | 'duplicate' | 'duplicate-without-ref';
	review?: 'ok' | 'limit';
	failPostOnce?: boolean;
	crosspost?: boolean;
};
type Write = {
	method: 'create' | 'put' | 'delete';
	collection: string;
	record?: Record<string, unknown>;
};

async function setup(page: Page, opts: Setup = {}) {
	await page.addInitScript((crosspost) => {
		localStorage.setItem('nagi-locale', 'ja');
		localStorage.setItem('nagi-last-post-scope', crosspost ? 'external' : 'feed');
		if (crosspost) localStorage.setItem('nagi-crosspost-bluesky', 'true');
	}, Boolean(opts.crosspost));
	const writes: Write[] = [];
	const reviews: unknown[] = [];
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [], records: [] } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.getLinkMetadata**', (route) =>
		route.fulfill({ json: { uri: ARTICLE, title: '明るいニュース', description: '説明' } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.getNewsSubmissionPreview**', (route) => {
		if (opts.preview === 'duplicate')
			return route.fulfill({
				status: 409,
				json: { error: 'duplicate_news', message: 'dup', existing: EXISTING },
			});
		if (opts.preview === 'duplicate-without-ref')
			return route.fulfill({ status: 409, json: { error: 'duplicate_news', message: 'dup' } });
		return route.fulfill({
			json: {
				articleId: 'user:story',
				url: ARTICLE,
				title: '明るいニュース',
				sourceName: 'Example News',
				sourceUrl: 'https://example.test',
			},
		});
	});
	await page.route('**/xrpc/com.suibari.nagi.requestNewsReview', (route) => {
		reviews.push(route.request().postDataJSON());
		if (opts.review === 'limit')
			return route.fulfill({
				status: 429,
				json: { error: 'news_daily_limit', message: 'limit' },
			});
		return route.fulfill({ json: { status: 'approved' } });
	});
	let failPost = Boolean(opts.failPostOnce);
	await page.route('**/xrpc/com.atproto.repo.createRecord', async (route) => {
		const body = route.request().postDataJSON();
		if (body.collection === 'com.suibari.nagi.post' && failPost) {
			failPost = false;
			return route.fulfill({ status: 500, json: { error: 'InternalError', message: 'PDS down' } });
		}
		writes.push({ method: 'create', collection: body.collection, record: body.record });
		await route.fulfill({
			json: { uri: `at://${did}/${body.collection}/new${writes.length}`, cid },
		});
	});
	await page.route('**/xrpc/com.atproto.repo.putRecord', async (route) => {
		const body = route.request().postDataJSON();
		writes.push({ method: 'put', collection: body.collection, record: body.record });
		await route.fulfill({ json: { uri: `at://${did}/${body.collection}/${body.rkey}`, cid } });
	});
	await page.route('**/xrpc/com.atproto.repo.deleteRecord', async (route) => {
		const body = route.request().postDataJSON();
		writes.push({ method: 'delete', collection: body.collection });
		await route.fulfill({ json: {} });
	});
	await page.goto('/dev/e2e/news-link-card');
	await page.getByRole('button', { name: 'Open composer with article' }).click();
	const composer = page.getByRole('dialog').last();
	await expect(composer.locator('.link-card-preview')).toContainText('明るいニュース');
	return { writes, reviews, composer };
}

const quoteOf = (write?: Write) =>
	(write?.record?.embed as { record?: unknown } | undefined)?.record;

const send = (composer: ReturnType<Page['getByRole']>) =>
	composer.getByRole('button', { name: /^投稿/ }).last().click();

test('posting without the toggle keeps the link card and adds no news', async ({ page }) => {
	const { writes, reviews, composer } = await setup(page);
	await send(composer);
	await expect.poll(() => writes.length).toBe(1);
	expect(writes[0].collection).toBe('com.suibari.nagi.post');
	expect(writes[0].record?.linkCards).toBeTruthy();
	expect(quoteOf(writes[0])).toBeUndefined();
	expect(reviews).toEqual([]);
});

test('the toggle turns the link card into a news quote created on send', async ({ page }) => {
	const { writes, reviews, composer } = await setup(page);
	await composer.getByRole('button', { name: 'ニュースとして追加' }).click();
	await expect(composer.locator('.composer-news')).toContainText('Example News');
	await expect(composer.locator('.link-card-preview')).toHaveCount(0);
	// オンにしただけでは何も作らない。
	expect(writes).toEqual([]);

	await send(composer);
	await expect.poll(() => writes.length).toBe(2);
	expect(writes[0].collection).toBe('com.suibari.nagi.news');
	expect(reviews).toEqual([{ subject: { uri: `at://${did}/com.suibari.nagi.news/new1`, cid } }]);
	expect(writes[1].collection).toBe('com.suibari.nagi.post');
	expect(quoteOf(writes[1])).toEqual({
		uri: `at://${did}/com.suibari.nagi.news/new1`,
		cid,
	});
	expect(writes[1].record?.linkCards).toBeUndefined();
});

test('turning the toggle off restores the link card', async ({ page }) => {
	const { composer } = await setup(page);
	await composer.getByRole('button', { name: 'ニュースとして追加' }).click();
	await composer.getByRole('button', { name: 'ニュースにするのをやめる' }).click();
	await expect(composer.locator('.link-card-preview')).toContainText('明るいニュース');
	await expect(composer.locator('.composer-news')).toHaveCount(0);
});

test('an article that is already news quotes the existing story', async ({ page }) => {
	const { writes, reviews, composer } = await setup(page, { preview: 'duplicate' });
	await composer.getByRole('button', { name: 'ニュースとして追加' }).click();
	await expect(composer.locator('.composer-news')).toContainText('明るいニュース');
	await send(composer);
	await expect.poll(() => writes.length).toBe(1);
	expect(quoteOf(writes[0])).toEqual(EXISTING);
	expect(reviews).toEqual([]);
});

test('without the existing story the toggle turns off with a reason', async ({ page }) => {
	const { composer } = await setup(page, { preview: 'duplicate-without-ref' });
	await composer.getByRole('button', { name: 'ニュースとして追加' }).click();
	await expect(composer.getByText('この記事はすでにニュースに追加されています。')).toBeVisible();
	await expect(composer.locator('.link-card-preview')).toContainText('明るいニュース');
});

test('the daily limit stops the post and falls back to the link card', async ({ page }) => {
	const { writes, composer } = await setup(page, { review: 'limit' });
	await composer.getByRole('button', { name: 'ニュースとして追加' }).click();
	await expect(composer.locator('.composer-news')).toContainText('Example News');
	await send(composer);
	await expect(composer.getByText('今日追加できるニュースの上限に達しました。')).toBeVisible();
	await expect(composer.locator('.link-card-preview')).toContainText('明るいニュース');
	expect(writes.map((write) => write.collection)).toEqual(['com.suibari.nagi.news']);

	// そのまま送り直すとリンクカードの投稿になり、受付に至らなかったレコードは消す。
	await send(composer);
	await expect.poll(() => writes.length).toBe(3);
	const post = writes.find((write) => write.collection === 'com.suibari.nagi.post');
	expect(quoteOf(post)).toBeUndefined();
	expect(post?.record?.linkCards).toBeTruthy();
	expect(writes).toContainEqual({ method: 'delete', collection: 'com.suibari.nagi.news' });
});

test('a failed post reuses the accepted news on retry', async ({ page }) => {
	const { writes, reviews, composer } = await setup(page, { failPostOnce: true });
	await composer.getByRole('button', { name: 'ニュースとして追加' }).click();
	await expect(composer.locator('.composer-news')).toContainText('Example News');
	await send(composer);
	await expect(composer.locator('.error').first()).toBeVisible();
	await send(composer);
	await expect.poll(() => writes.length).toBe(2);
	expect(writes.map((write) => write.collection)).toEqual([
		'com.suibari.nagi.news',
		'com.suibari.nagi.post',
	]);
	expect(reviews).toHaveLength(1);
});

test('the Bluesky copy links to the Nagi news page, not the article', async ({ page }) => {
	const { writes, composer } = await setup(page, { crosspost: true });
	await expect(composer.getByRole('button', { name: /投稿範囲：Blueskyにも/ })).toBeVisible();
	await composer.getByRole('button', { name: 'ニュースとして追加' }).click();
	await expect(composer.locator('.composer-news')).toContainText('Example News');
	await send(composer);
	await expect
		.poll(() => writes.some((write) => write.collection === 'app.bsky.feed.post'))
		.toBe(true);
	const copy = writes.find((write) => write.collection === 'app.bsky.feed.post');
	const embed = copy?.record?.embed as { external?: { uri: string } } | undefined;
	expect(embed?.external?.uri).toBe('https://nagi.suibari.com/news/new1');
});
