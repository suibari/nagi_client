import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 900 } });

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
});

test('ダークテーマで投稿に重なる部分も「もっと見る」が手前に表示される', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-11-29T12:00:00+09:00'));
	await page.addInitScript(() => localStorage.setItem('nagi-theme', 'dark'));
	await page.route('**/xrpc/com.suibari.nagi.getTimeline?*', (route) =>
		route.fulfill({
			json: {
				items: Array.from({ length: 15 }, (_, i) => ({
					uri: `at://did:plc:author/com.suibari.nagi.post/${i}`,
					cid: String(i),
					author: { did: 'did:plc:author', handle: 'author.example' },
					text: `フィードの投稿 ${i}`,
					createdAt: '2026-11-29T00:00:00Z',
					indexedAt: '2026-11-29T00:00:00Z',
					reactions: [],
					isBot: false,
					isAffirmation: false,
				})),
				hasMore: false,
			},
		}),
	);
	await page.goto('/feed?tab=global');
	const more = page.getByRole('button', { name: 'もっと見る' });
	const post = page.locator('main .bubble').filter({ hasText: 'フィードの投稿 7' });
	await expect(post).toBeVisible();
	await expect
		.poll(() =>
			post.evaluate((bubble) => {
				const trigger = document.querySelector('.side-nav-more button')!;
				const offset = bubble.getBoundingClientRect().top - trigger.getBoundingClientRect().top;
				if (Math.abs(offset) > 1) window.scrollBy({ top: offset, behavior: 'instant' });
				return Math.abs(offset);
			}),
		)
		.toBeLessThanOrEqual(1);
	await more.click();
	const menu = page.getByRole('menu', { name: 'もっと見る' });
	const radio = menu.getByRole('menuitem', { name: 'ラジオ' });
	await expect(menu.getByRole('menuitem', { name: 'ニュース' })).toBeFocused();
	await expect(menu).toHaveCSS('background-color', /^rgb\(/);

	const radioBox = (await radio.boundingBox())!;
	const postBox = (await post.boundingBox())!;
	const x = radioBox.x + radioBox.width - 12;
	const y = radioBox.y + radioBox.height / 2;
	expect(x).toBeGreaterThan(postBox.x);
	expect(x).toBeLessThan(postBox.x + postBox.width);
	expect(y).toBeGreaterThan(postBox.y);
	expect(y).toBeLessThan(postBox.y + postBox.height);
	expect(
		await radio.evaluate((item, { x, y }) => item.contains(document.elementFromPoint(x, y)), {
			x,
			y,
		}),
	).toBe(true);
	await page.mouse.click(x, y);
	await expect(page).toHaveURL(/\/(radio|login)$/);
});

test('もっと見るのポップアップをキーボードとクリックで開閉できる（UI-09）', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2026-12-10T12:00:00+09:00'));
	await page.goto('/feed');
	const sidebar = page.locator('.sidebar-left');
	await expect(sidebar.locator('a[href="/radio"]')).toHaveCount(0);
	const more = sidebar.getByRole('button', { name: 'もっと見る' });
	const advent = page.locator('[role="menuitem"][href="/advent"]');
	const news = page.getByRole('menuitem', { name: 'ニュース' });
	const radio = page.getByRole('menuitem', { name: 'ラジオ' });
	// hydration 前の操作は捨てられるので、開くまで押し直す。
	await expect(async () => {
		if (!(await radio.isVisible())) await more.press('Enter');
		await expect(radio).toBeVisible({ timeout: 500 });
	}).toPass();
	await expect(news).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(page.getByRole('menuitem', { name: 'Space' })).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(radio).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(advent).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(radio).toBeHidden();
	await expect(more).toBeFocused();

	await more.click();
	await page.locator('main').click({ position: { x: 5, y: 5 } });
	await expect(radio).toBeHidden();
	await expect(more).toBeFocused();

	await more.click();
	await radio.click();
	await expect(page).toHaveURL(/\/(radio|login)/);
});

test('Space は「もっと見る」の中から Nagi Space を新しいタブで開くリンク（UI-10）', async ({
	page,
}) => {
	await page.goto('/feed');
	const left = page.locator('.sidebar-left');
	const space = page.getByRole('menuitem', { name: 'Space' });
	await expect(async () => {
		if (!(await space.isVisible())) await left.locator('.side-nav-more button').press('Enter');
		await expect(space).toBeVisible({ timeout: 500 });
	}).toPass();
	await expect(space).toHaveAttribute('href', 'https://nagi-space.suibari.com/');
	await expect(space).toHaveAttribute('target', '_blank');
	await expect(space).toHaveAttribute('rel', 'noopener');
	await expect(left.getByRole('link', { name: 'ゼンカツ！', exact: true })).toBeVisible();
});

for (const width of [1280, 820])
	for (const badge of [true, false])
		test(`Space開催中の点と「開催中」（幅${width}、印: ${badge}、UI-10・UI-29）`, async ({
			page,
		}) => {
			const viewer = 'did:plc:space-viewer';
			await page.setViewportSize({ width, height: 900 });
			// アドカレの未読の点と混ざらない日にする。
			await page.clock.setFixedTime(new Date('2026-11-20T12:00:00+09:00'));
			await page.route('**/xrpc/**', (route) =>
				route.fulfill({
					json: { items: [], count: 0, cards: [], uris: [], actors: [], drafts: [], records: [] },
				}),
			);
			await page.route('**/xrpc/com.suibari.nagi.getPreferences', (route) =>
				route.fulfill({
					json: { readPositions: [], emojiFavorites: [], featureSwitches: { spacesBadge: badge } },
				}),
			);
			await page.route('https://nagi-space.suibari.com/api/live', (route) =>
				route.fulfill({ json: { live: true }, headers: { 'access-control-allow-origin': '*' } }),
			);
			await page.goto('/feed?tab=global');
			const more = page.locator('.side-nav-more button');
			await expect(more).toBeVisible();
			const live = page.waitForResponse('https://nagi-space.suibari.com/api/live');
			const preferences = page.waitForResponse('**/xrpc/com.suibari.nagi.getPreferences');
			await page.evaluate(async (did) => {
				const sessionPath = '/src/lib/oauth/session.svelte.ts';
				const { session } = await import(/* @vite-ignore */ sessionPath);
				session.set({
					did,
					fetchHandler: (path: string, init?: RequestInit) => fetch(path, init),
				});
			}, viewer);
			await Promise.all([live, preferences]);
			const dot = more.locator('.nav-unread-dot');
			await expect(dot).toHaveCount(badge ? 1 : 0);
			await more.click();
			const space = page.getByRole('menuitem', { name: 'Space' });
			await expect(space).toHaveAttribute('href', /did=did%3Aplc%3Aspace-viewer/);
			const label = space.getByText('開催中', { exact: true });
			if (badge) {
				await expect(label).toBeVisible();
				expect((await label.boundingBox())!.width).toBeGreaterThan(20);
			} else await expect(label).toHaveCount(0);
		});
