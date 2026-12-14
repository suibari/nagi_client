import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
});

async function open(page: Page, opened: number, people: number) {
	await page.goto('/dev/advent');
	await page.getByLabel(/みんなの飾りの人数/).fill(String(people));
	await page.getByLabel(/開いた日数/).fill(String(opened));
}

test('25日より前は人数によらない空の枠だけを出す（SEASON-18）', async ({ page }) => {
	await open(page, 24, 5);
	await expect(page.locator('.socket')).toHaveCount(19);
	await page.getByLabel(/みんなの飾りの人数/).fill('150');
	await expect(page.locator('.socket')).toHaveCount(19);
	await expect(page.getByRole('group', { name: /皆さんの飾り/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: '自分の飾りを見る' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'プレゼントを見る' })).toHaveCount(0);
});

test('25日に灯り、少ないうちはアバター、多ければ光の点にする（SEASON-19）', async ({ page }) => {
	await open(page, 25, 10);
	await page.getByLabel('プレゼントの手紙を開けたことにする').check();
	const group = page.getByRole('group', { name: /皆さんの飾り/ });
	await expect(page.locator('.socket')).toHaveCount(0);
	await expect(group.getByRole('button')).toHaveCount(10);
	await expect(group.locator('.face')).toHaveCount(10);

	await page.getByLabel(/みんなの飾りの人数/).fill('40');
	await expect(group.locator('.face')).toHaveCount(1);
	await expect(group.locator('.mine.face')).toHaveCount(1);
	await expect(group.locator('.dot')).toHaveCount(39);
	await expect(page.getByText(/\d+人/)).toHaveCount(0);

	await page.getByRole('button', { name: '自分の飾りを見る' }).click();
	await expect(page.getByRole('tooltip')).toContainText('あなたの飾り');
});

test('ゲストには名前のない光の点だけを出す（SEASON-19）', async ({ page }) => {
	await open(page, 25, 10);
	await page.getByLabel('ゲストとして見る').check();
	const group = page.getByRole('group', { name: /皆さんの飾り/ });
	await expect(group.getByRole('button')).toHaveCount(0);
	await expect(group.locator('.dot')).toHaveCount(10);
	await expect(page.getByRole('button', { name: '自分の飾りを見る' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'プレゼントを見る' })).toHaveCount(0);
});

test('選ばれなかった人へ、手紙でプレゼントカードを渡す（SEASON-20・21）', async ({ page }) => {
	await open(page, 25, 10);
	// 開発用ページは開いた日数を変えても手紙を決め直さないので、作り直させる。
	const opened = page.getByLabel('プレゼントの手紙を開けたことにする');
	await opened.check();
	await opened.uncheck();
	await page.getByRole('button', { name: 'すぐにカードを見る' }).click();
	const dialog = page.getByRole('dialog', { name: 'あなたへのクリスマスプレゼントです' });
	await expect(
		dialog.getByRole('heading', { name: '12月のNagiで、いっしょに過ごせたこと' }),
	).toBeVisible();
	for (const name of ['Nagiでシェア', 'Blueskyでシェア', 'Xでシェア', 'リンクをコピー'])
		await expect(dialog.getByRole('button', { name })).toBeVisible();
	await dialog.getByRole('button', { name: '閉じる' }).click();
	await page.getByRole('button', { name: 'プレゼントを見る' }).click();
	await expect(
		page.getByRole('dialog', { name: 'あなたへのクリスマスプレゼントです' }),
	).toBeVisible();
});
