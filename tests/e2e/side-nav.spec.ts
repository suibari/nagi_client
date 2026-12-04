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
	await expect(radio).toBeFocused();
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
	const radio = page.getByRole('menuitem', { name: 'ラジオ' });
	// hydration 前の操作は捨てられるので、開くまで押し直す。
	await expect(async () => {
		if (!(await radio.isVisible())) await more.press('Enter');
		await expect(radio).toBeVisible({ timeout: 500 });
	}).toPass();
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

test('Space は Nagi Space を新しいタブで開くリンク（UI-10）', async ({ page }) => {
	await page.goto('/feed');
	const space = page.locator('.sidebar-left').getByRole('link', { name: 'Space' });
	await expect(space).toHaveAttribute('href', 'https://nagi-space.suibari.com/');
	await expect(space).toHaveAttribute('target', '_blank');
	await expect(space).toHaveAttribute('rel', 'noopener');
	await expect(
		page.locator('.sidebar-left').getByRole('link', { name: 'ゼンカツ！', exact: true }),
	).toBeVisible();
});
