import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
});

for (const width of [375, 1280]) {
	test(`checklist progresses and celebrates at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		await page.goto('/dev/e2e/welcome-tutorial');
		const dialog = page.getByRole('dialog', { name: 'Nagiのはじめかた' });
		await expect(dialog).toBeVisible();
		await expect(dialog.getByLabel('3つ中0つ完了')).toBeVisible();
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		);
		expect(overflow).toBeLessThanOrEqual(0);

		await dialog.getByRole('button', { name: '閉じる' }).click();
		await expect(dialog).toBeHidden();
		const entry = page.getByRole('button', { name: 'Nagiのはじめかたを開く' });
		await expect(entry).toBeVisible();

		await page.getByRole('button', { name: 'complete reaction' }).click();
		await page.getByRole('button', { name: 'complete card' }).click();
		await expect(entry.getByLabel('3つ中2つ完了')).toBeVisible();
		await expect(dialog).toBeHidden();

		// 3つ目で、閉じていても開き直して完了を見せる。入口は役目を終えて消える。
		await page.getByRole('button', { name: 'complete post' }).click();
		await expect(dialog).toBeVisible();
		await expect(dialog.getByText('ぜんぶ試せました')).toBeVisible();
		await expect(dialog.getByLabel('3つ中3つ完了')).toBeVisible();
		await expect(entry).toBeHidden();
	});
}

test('dismissing the entry hides it and remembers the choice', async ({ page }) => {
	await page.goto('/dev/e2e/welcome-tutorial?closed');
	const entry = page.getByRole('button', { name: 'Nagiのはじめかたを開く' });
	await expect(entry).toBeVisible();
	await page.getByRole('button', { name: 'もう表示しない' }).click();
	await expect(entry).toBeHidden();
	const saved = await page.evaluate(() =>
		localStorage.getItem('nagi-welcome-tutorial:did:plc:welcome-tutorial-preview'),
	);
	expect(JSON.parse(saved ?? '{}')).toMatchObject({ dismissed: true });
});

test('tasks start with the ones that need no writing, and the mood graph is gone', async ({
	page,
}) => {
	await page.goto('/dev/e2e/welcome-tutorial');
	const dialog = page.getByRole('dialog', { name: 'Nagiのはじめかた' });
	await expect(dialog.locator('.task-title')).toHaveText([
		'誰かに絵文字を送ってみましょう',
		'今日のカードを引いてみましょう',
		'思ったことをポストしてみましょう',
	]);
	await expect(dialog.getByText('感情グラフ')).toHaveCount(0);
});

test('the post task explains who can see a post and links to crosspost settings', async ({
	page,
}) => {
	await page.goto('/dev/e2e/welcome-tutorial');
	const dialog = page.getByRole('dialog', { name: 'Nagiのはじめかた' });
	await expect(dialog.locator('.task')).toHaveCount(3);
	const post = dialog.getByRole('button', { name: /思ったことをポストしてみましょう/ });
	await expect(post).toContainText('「こっそり」');
	await expect(post).toContainText('Blueskyへの同時投稿');
	await dialog.getByRole('link', { name: 'クロスポストを設定する' }).click();
	await expect(page).toHaveURL(/\/settings\/crosspost$/);
	await expect(dialog).toBeHidden();
});

const sampleDraw = {
	card: {
		id: 1,
		volume: 1,
		rarity: 'R',
		attribute: 'light',
		atk: 1200,
		def: 800,
		nameJa: 'はじめの一歩',
		nameEn: 'First Step',
		raceJa: 'ことば族',
		raceEn: 'Wordfolk',
		textJa: 'ここに来たこと、それだけでえらい。',
		textEn: 'Coming here at all is already something.',
		owned: true,
		instanceId: 'preview',
		duplicateCount: 1,
	},
	source: 'my_nagi',
	alreadyDrawn: false,
	isNew: true,
	commentPending: false,
	drawStatus: { canDraw: false, nextDrawAt: '2099-01-01T00:00:00Z' },
	drawDate: '2026-12-17',
};

test('a card is drawn right there and the tutorial comes back', async ({ page }) => {
	await page.route('**/xrpc/com.suibari.nagi.drawCard**', (route) =>
		route.fulfill({ json: sampleDraw }),
	);
	await page.goto('/dev/e2e/welcome-tutorial');
	const dialog = page.getByRole('dialog', { name: 'Nagiのはじめかた' });
	await dialog.getByRole('button', { name: /今日のカードを引いてみましょう/ }).click();
	await expect(page).toHaveURL(/\/dev\/e2e\/welcome-tutorial$/);
	await expect(dialog).toBeHidden();
	const skip = page.getByRole('button', { name: '演出をスキップ' });
	if (await skip.isVisible().catch(() => false)) await skip.click();
	const collection = page.getByRole('link', { name: /コレクションを見る/ });
	await expect(collection).toBeVisible();
	await expect(collection).toHaveAttribute('href', /\/profile\/.+\?tab=cards$/);
	await page.keyboard.press('Escape');
	await expect(dialog).toBeVisible();
	await expect(dialog.getByLabel('3つ中1つ完了')).toBeVisible();
});

test('the reaction row goes to the feed', async ({ page }) => {
	await page.goto('/dev/e2e/welcome-tutorial');
	const dialog = page.getByRole('dialog', { name: 'Nagiのはじめかた' });
	await dialog.getByRole('button', { name: /誰かに絵文字を送ってみましょう/ }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(dialog).toBeHidden();
});

test.describe('first week hints (PROFILE-21)', () => {
	for (const width of [375, 1280]) {
		test(`day 2 offers the three-line diary to someone who has posted at ${width}px`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 800 });
			await page.goto('/dev/e2e/welcome-tutorial?day=2&done=post&closed');
			const hint = page.getByRole('button', { name: /3行日記を書いてみませんか/ });
			await expect(hint).toBeVisible();
			await expect(page.getByRole('button', { name: 'Nagiのはじめかたを開く' })).toBeHidden();
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
			);
			expect(overflow).toBeLessThanOrEqual(0);

			// 閉じたらその日は出さず、未完了のチュートリアルの入口に戻る。
			await page.getByRole('button', { name: '今日は表示しない' }).click();
			await expect(hint).toBeHidden();
			await expect(page.getByRole('button', { name: 'Nagiのはじめかたを開く' })).toBeVisible();
		});
	}

	test('the diary hint opens the composer on the three-line diary tab', async ({ page }) => {
		await page.goto('/dev/e2e/welcome-tutorial?day=3&done=post&closed');
		await page.getByRole('button', { name: /3行日記を書いてみませんか/ }).click();
		await expect(page.getByRole('tab', { name: '3行日記', selected: true })).toBeVisible();
		await expect(page.getByRole('button', { name: /3行日記を書いてみませんか/ })).toBeHidden();
	});

	test('day 4 offers the mood graph and goes to the diary', async ({ page }) => {
		await page.goto('/dev/e2e/welcome-tutorial?day=4&done=post&closed');
		await page.getByRole('button', { name: /感情グラフを見てみませんか/ }).click();
		await expect(page).toHaveURL(/\/diary$/);
	});

	test('someone who has not posted only sees the tutorial entry', async ({ page }) => {
		await page.goto('/dev/e2e/welcome-tutorial?day=2&done=reaction,card&closed');
		await expect(page.getByRole('button', { name: 'Nagiのはじめかたを開く' })).toBeVisible();
		await expect(page.getByText('3行日記を書いてみませんか')).toHaveCount(0);
	});

	test('day 6 offers custom tabs even to someone who has not posted, and opens the tab settings', async ({
		page,
	}) => {
		await page.goto('/dev/e2e/welcome-tutorial?day=6&done=reaction,card&closed');
		const hint = page.getByRole('button', { name: /Blueskyのフィードをタブに並べてみませんか/ });
		await expect(hint).toBeVisible();
		await expect(hint).toContainText('Blueskyの通知もNagiで見られます');
		await hint.click();
		await expect(page).toHaveURL(
			/\/settings\/feed-tabs\?returnTo=%2F$|\/settings\/feed-tabs\?returnTo=\/$/,
		);
	});

	test('the custom tabs hint stays away from someone who already has a Bluesky tab', async ({
		page,
	}) => {
		await page.goto('/dev/e2e/welcome-tutorial?day=7&done=post&closed&bskytab');
		await expect(page.getByRole('button', { name: 'Nagiのはじめかたを開く' })).toBeVisible();
		await expect(page.getByText('Blueskyのフィードをタブに並べてみませんか')).toHaveCount(0);
	});

	test('day 8 offers Zenkatsu even to someone who has not posted, and opens it', async ({
		page,
	}) => {
		await page.goto('/dev/e2e/welcome-tutorial?day=6&done=reaction,card&closed');
		await expect(page.getByText('ゼンカツ！に参加してみませんか')).toHaveCount(0);
		await page.goto('/dev/e2e/welcome-tutorial?day=8&done=reaction,card&closed');
		const hint = page.getByRole('button', { name: /ゼンカツ！に参加してみませんか/ });
		await expect(hint).toBeVisible();
		await hint.click();
		await expect(page).toHaveURL(/\/cards$/);
	});

	test('nothing shows from day 10', async ({ page }) => {
		await page.goto('/dev/e2e/welcome-tutorial?day=10&done=post&closed');
		await expect(page.getByRole('button', { name: 'Nagiのはじめかたを開く' })).toBeVisible();
		for (const text of [
			'3行日記を書いてみませんか',
			'感情グラフを見てみませんか',
			'Blueskyのフィードをタブに並べてみませんか',
			'ゼンカツ！に参加してみませんか',
		])
			await expect(page.getByText(text)).toHaveCount(0);
	});
});
