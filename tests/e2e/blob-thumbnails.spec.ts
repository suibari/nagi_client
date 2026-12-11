import { expect, test, type Page } from '@playwright/test';

// 1x1 の画像。CDN と AppView の応答の中身はどちらでもよい。
const image =
	'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="#8ab"/></svg>';
const did = 'did:plc:thumbauthor';
const okCover = 'bafkreiokcover';
const brokenCover = 'bafkreibrokencover';
const avatarCid = 'bafkreiavatar';
const blobPath = (cid: string) => `/api/blob/${encodeURIComponent(did)}/${cid}`;
const author = { did, handle: 'thumb.example', displayName: 'サムネ', avatar: blobPath(avatarCid) };
const blog = (rkey: string, title: string, day: number) => ({
	uri: `at://${did}/site.standard.document/${rkey}`,
	text: `# ${title}\n\n${title}の本文です。`,
	createdAt: `2026-11-${String(day).padStart(2, '0')}T00:00:00.000Z`,
	indexedAt: `2026-11-${String(day).padStart(2, '0')}T00:00:00.000Z`,
	author,
	reactions: [],
	tags: ['テスト'],
});
const blogs = [blog('ok', '縮小版が取れる記事', 2), blog('broken', '縮小版が取れない記事', 1)];
const covers: Record<string, string> = { ok: okCover, broken: brokenCover };

async function mock(page: Page) {
	const cdnRequests: string[] = [];
	const originalRequests: string[] = [];
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	// 後から登録した route が優先されるので、汎用の xrpc を先に置く。
	await page.route('**/xrpc/**', (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop();
		if (method === 'com.suibari.nagi.listIndexableBlogs')
			return route.fulfill({ json: { hasMore: false, items: blogs } });
		return route.fulfill({ json: { items: [], uris: [], cards: [], drafts: [], folders: [] } });
	});
	await page.route('https://plc.directory/**', (route) =>
		route.fulfill({
			json: {
				id: did,
				service: [
					{
						id: '#atproto_pds',
						type: 'AtprotoPersonalDataServer',
						serviceEndpoint: 'https://pds.test',
					},
				],
			},
		}),
	);
	await page.route('https://pds.test/xrpc/com.atproto.repo.getRecord**', (route) => {
		const rkey = new URL(route.request().url()).searchParams.get('rkey') ?? '';
		return route.fulfill({
			json: {
				uri: `at://${did}/site.standard.document/${rkey}`,
				cid: 'bafyrecord',
				value: {
					title: blogs
						.find((item) => item.uri.endsWith(`/${rkey}`))
						?.text.slice(2)
						.split('\n')[0],
					tags: ['テスト'],
					coverImage: {
						$type: 'blob',
						ref: { $link: covers[rkey] },
						mimeType: 'image/png',
						size: image.length,
					},
				},
			},
		});
	});
	await page.route('https://cdn.bsky.app/**', (route) => {
		const url = route.request().url();
		cdnRequests.push(url);
		if (url.includes(brokenCover)) return route.fulfill({ status: 502, body: '' });
		return route.fulfill({ contentType: 'image/svg+xml', body: image });
	});
	await page.route('**/api/blob/**', (route) => {
		originalRequests.push(route.request().url());
		return route.fulfill({ contentType: 'image/svg+xml', body: image });
	});
	return { cdnRequests, originalRequests };
}

test('blog cards and avatars load CDN thumbnails and fall back to the original (MEDIA-07)', async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const requests = await mock(page);
	await page.goto('/blog');

	const list = page.locator('.blog-list');
	const okImage = list.locator('[data-post-uri$="/ok"] .blog-card-cover img');
	const brokenImage = list.locator('[data-post-uri$="/broken"] .blog-card-cover img');
	await expect(okImage).toHaveAttribute(
		'src',
		`https://cdn.bsky.app/img/feed_thumbnail/plain/${did}/${okCover}@jpeg`,
	);
	// 縮小版が取れない記事だけ原寸に切り替わる。
	await expect(brokenImage).toHaveAttribute('src', new RegExp(`/api/blob/[^/]+/${brokenCover}$`));
	await expect(brokenImage).toHaveJSProperty('complete', true);
	expect(await brokenImage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
	await expect(list.locator('[data-post-uri$="/ok"] .avatar img')).toHaveAttribute(
		'src',
		`https://cdn.bsky.app/img/avatar_thumbnail/plain/${did}/${avatarCid}@jpeg`,
	);

	expect(requests.originalRequests.some((url) => url.includes(okCover))).toBe(false);
	expect(requests.originalRequests.some((url) => url.includes(avatarCid))).toBe(false);
	expect(requests.originalRequests.some((url) => url.includes(brokenCover))).toBe(true);
});
