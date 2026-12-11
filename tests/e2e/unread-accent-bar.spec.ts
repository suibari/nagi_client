import { expect, test } from '@playwright/test';

const bot = { did: 'did:plc:bot', handle: 'bot.nagi.example', displayName: 'botたん', isBot: true };
const hasBar = (shadow: string) => /inset/.test(shadow) && shadow !== 'none';

test('unread notifications show the accent bar, read ones do not (NOTIFY-11)', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	const notification = (id: string, readAt?: string) => ({
		id,
		type: 'mood',
		actor: bot,
		subjectUri: 'at://did:plc:notifications-viewer',
		reasonUri: `at://did:plc:notifications-viewer/mood/${id}`,
		createdAt: new Date().toISOString(),
		...(readAt ? { readAt } : {}),
	});
	await page.route('**/xrpc/com.suibari.nagi.getNotifications**', (route) =>
		route.fulfill({
			json: { items: [notification('new'), notification('old', '2026-12-01T00:00:00.000Z')] },
		}),
	);
	await page.route('**/xrpc/com.suibari.nagi.getUnreadCount**', (route) =>
		route.fulfill({ json: { count: 1 } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.updateSeen**', (route) => route.fulfill({ json: {} }));
	await page.goto('/dev/e2e/notifications');
	const rows = page.locator('.notification.card');
	await expect(rows).toHaveCount(2);
	const shadows = await rows.evaluateAll((nodes) =>
		nodes.map((node) => ({
			unread: node.classList.contains('unread'),
			shadow: getComputedStyle(node).boxShadow,
			radius: getComputedStyle(node).borderRadius,
		})),
	);
	expect(shadows.find((row) => row.unread)?.shadow).toMatch(/inset/);
	// 角丸があると inset の影が上下端で曲がり、左カッコ形になる（#341）。
	expect(shadows.find((row) => row.unread)?.radius).toBe('0px');
	expect(hasBar(shadows.find((row) => !row.unread)?.shadow ?? 'none')).toBe(false);
});

test('unread news cards on the news page show the accent bar', async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', 'ja');
		localStorage.setItem(
			'nagi.news-read-state.v1.guest',
			JSON.stringify({
				initialized: true,
				seen: { indexedAt: '2026-12-01T00:00:00.000Z', uri: 'at://did:plc:news/old' },
			}),
		);
	});
	const news = (key: string, indexedAt: string) => ({
		uri: `at://did:plc:news/com.suibari.nagi.news/${key}`,
		cid: key,
		articleId: key,
		url: `https://example.com/${key}`,
		title: `ニュース${key}`,
		botComment: '',
		lang: 'ja',
		createdAt: indexedAt,
		indexedAt,
		publishedAt: indexedAt,
		reactions: [],
	});
	await page.route('**/xrpc/**', (route) =>
		route.request().url().includes('com.suibari.nagi.getPositiveNews')
			? route.fulfill({
					json: {
						items: [
							news('new', '2026-12-08T00:00:00.000Z'),
							news('old', '2026-11-30T00:00:00.000Z'),
						],
					},
				})
			: route.fulfill({ json: {} }),
	);
	await page.goto('/news');
	await expect(page.locator('.news-card.unread')).toHaveCount(1, { timeout: 20_000 });
	await expect(page.locator('.news-card.unread')).toHaveCSS('box-shadow', /inset/);
	await expect(page.locator('.news-card.unread')).toHaveCSS('border-radius', '0px');
});

test('the radio frame shows no accent bar', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => route.fulfill({ json: {} }));
	await page.goto('/dev/e2e/radio');
	const frame = page.getByTestId('lastfm-radio').locator('.radio-content');
	await expect(frame).toBeVisible({ timeout: 20_000 });
	expect(hasBar(await frame.evaluate((node) => getComputedStyle(node).boxShadow))).toBe(false);
});
