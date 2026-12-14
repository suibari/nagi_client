import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
});

async function open(page: Page, opened: number, people: number) {
	await page.goto('/dev/advent');
	await page.getByLabel(/みんなの飾りの人数/).fill(String(people));
	await page.getByLabel(/開いた日数/).fill(String(opened));
}

test('25日より前は、アバターになる位置の光の点が日ごとに増える（SEASON-18）', async ({ page }) => {
	await open(page, 3, 5);
	await expect(page.getByRole('group', { name: /皆さんの飾り/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: '自分の飾りを見る' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'プレゼントを見る' })).toHaveCount(0);
	const lights = page.locator('.prelude');
	await expect(lights).toHaveCount(5);
	await page.getByLabel(/開いた日数/).fill('12');
	await expect(lights).toHaveCount(19);
	// 数は人数によらない。
	await page.getByLabel(/みんなの飾りの人数/).fill('150');
	await expect(lights).toHaveCount(19);
	await page.getByLabel(/開いた日数/).fill('24');
	await expect(lights).toHaveCount(37);
	await expect(page.locator('.garland-lit')).toHaveCount(0);
	await page.getByLabel(/開いた日数/).fill('25');
	await expect(lights).toHaveCount(0);
	await expect(page.getByRole('group', { name: /皆さんの飾り/ })).toHaveCount(1);
});

test('25日に灯り、少ないうちはアバター、多ければ光の点にする（SEASON-19）', async ({ page }) => {
	await open(page, 25, 10);
	await page.getByLabel('プレゼントの手紙を開けたことにする').check();
	const group = page.getByRole('group', { name: /皆さんの飾り/ });
	await expect(group.getByRole('button')).toHaveCount(10);
	await expect(group.locator('.face')).toHaveCount(10);

	await page.getByLabel(/みんなの飾りの人数/).fill('37');
	await expect(group.locator('.face')).toHaveCount(37);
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
	await page.goto('/dev/advent');
	// 公開投稿の無い人（個別の文面が無い）は定型文。手紙が開く前に切り替える。
	await page.getByLabel('プレゼントを個別の文面にする（外すと定型文）').uncheck();
	await page.getByLabel(/みんなの飾りの人数/).fill('10');
	await page.getByLabel(/開いた日数/).fill('25');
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

test('公開投稿のある人には、botたんが書いた個別の文面のプレゼントカードを渡す（SEASON-23）', async ({
	page,
}) => {
	await open(page, 25, 10);
	const opened = page.getByLabel('プレゼントの手紙を開けたことにする');
	await opened.check();
	await page.getByRole('button', { name: 'プレゼントを見る' }).click();
	const dialog = page.getByRole('dialog', { name: 'あなたへのクリスマスプレゼントです' });
	await expect(dialog.getByRole('heading', { name: '焼きたてのメロンパン' })).toBeVisible();
	await expect(dialog.getByText(/はじめて焼いたメロンパン/).first()).toBeVisible();
	await expect(dialog.getByText('12月のNagiで、いっしょに過ごせたこと')).toHaveCount(0);
});

const width = async (page: Page, selector: string) =>
	(await page.locator(selector).first().boundingBox())!.width;

test('飾りは同じ大きさで、その日の飾りだけ大きい。星には飾りを置かない（SEASON-22）', async ({
	page,
}) => {
	await open(page, 24, 10);
	const tree = page.locator('.tree-box');
	await expect(tree.getByRole('button', { name: /12月24日/ })).toHaveCount(1);
	await expect(tree.getByRole('button', { name: /12月25日/ })).toHaveCount(0);
	await expect(tree.locator('.ornament.latest')).toHaveCount(1);
	const latest = await width(page, '.tree-box > .ornament.latest');
	const small = await width(page, '.tree-box > .ornament:not(.latest)');
	expect(latest).toBeGreaterThan(small * 2);

	await page.getByLabel(/開いた日数/).fill('25');
	await page.getByLabel('プレゼントの手紙を開けたことにする').check();
	await expect(tree.locator('.ornament.latest')).toHaveCount(0);
	await expect(tree.getByRole('button', { name: /12月25日/ })).toHaveCount(0);
	const day = await width(page, '.tree-box > .ornament');
	const face = await width(page, '.layer .face:not(.mine)');
	expect(Math.abs(day - face)).toBeLessThan(1);
	await expect(
		page.getByText('Nagiのみんなの飾りが飾られました。メリークリスマス！'),
	).toBeVisible();
});
