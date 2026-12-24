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

test('25日に灯り、ログイン中は人数によらずアバターにする（SEASON-19）', async ({ page }) => {
	await open(page, 25, 10);
	await page.getByLabel('プレゼントの手紙を開けたことにする').check();
	await page.getByLabel('カードに選ばれた人もみんなの飾りの対象者に入れる').uncheck();
	const group = page.getByRole('group', { name: /皆さんの飾り/ });
	await expect(group.getByRole('button')).toHaveCount(10);
	await expect(group.locator('.face')).toHaveCount(10);

	await page.getByLabel(/みんなの飾りの人数/).fill('37');
	await expect(group.locator('.face')).toHaveCount(37);
	await page.getByLabel(/みんなの飾りの人数/).fill('40');
	await expect(group.locator('.face')).toHaveCount(40);
	await expect(group.locator('.dot')).toHaveCount(0);
	await expect(group.locator('.mine.face')).toHaveCount(1);
	await expect(page.getByText(/\d+人/)).toHaveCount(0);

	await page.getByRole('button', { name: '自分の飾りを見る' }).click();
	await expect(page.getByRole('tooltip')).toContainText('あなたの飾り');
});

test('カードに選ばれた人のみんなの飾りは出さず、番号付きの飾りだけにする（SEASON-19）', async ({
	page,
}) => {
	await open(page, 25, 40);
	await page.getByLabel('プレゼントの手紙を開けたことにする').check();
	const group = page.getByRole('group', { name: /皆さんの飾り/ });
	// 40人のうち、3つに1つ（13人）はカードに選ばれた人。
	await expect(group.getByRole('button')).toHaveCount(27);
	const tree = page.locator('.tree-box');
	await expect(tree.getByRole('button', { name: /ユーザー2さん/ })).toHaveCount(1);
	await expect(group.getByRole('button', { name: /ユーザー\d+さん/ })).toHaveCount(0);

	// ゲストにも人の情報が付くので、同じように1人1つになる。
	await page.getByLabel('ゲストとして見る').check();
	await expect(group.getByRole('button')).toHaveCount(27);
	await expect(group.getByRole('button', { name: /ユーザー\d+さん/ })).toHaveCount(0);
	// 古い AppView のゲスト向けの応答（位置だけ）では照合できず、全員ぶんの光が残る。
	await page.getByLabel('ほかの人の飾りにプレゼントを付ける').uncheck();
	await expect(group.locator('.dot')).toHaveCount(40);
});

test('自分の飾りを押すと、選ばれなかった人はプレゼントが開く（SEASON-20）', async ({ page }) => {
	await open(page, 25, 40);
	await page.getByLabel('プレゼントの手紙を開けたことにする').check();
	const group = page.getByRole('group', { name: /皆さんの飾り/ });
	const mine = group.getByRole('button', { name: 'あなたの飾り（押すとプレゼントを開きます）' });
	await mine.click();
	await expect(
		page.getByRole('dialog', { name: 'あなたへのクリスマスプレゼントです' }),
	).toBeVisible();
	await page.getByRole('button', { name: '閉じる' }).click();
	// 「プレゼントを見る」も残す。
	await page.getByRole('button', { name: 'プレゼントを見る' }).click();
	await expect(
		page.getByRole('dialog', { name: 'あなたへのクリスマスプレゼントです' }),
	).toBeVisible();
	await page.getByRole('button', { name: '閉じる' }).click();

	// 飾りにプレゼントを付けない古い AppView では、ほかの人の飾りは名前の吹き出し。
	await page.getByLabel('ほかの人の飾りにプレゼントを付ける').uncheck();
	await group.getByRole('button', { name: 'ひと0さんの飾り' }).click();
	await expect(page.getByRole('tooltip')).toContainText('ひと0');
	await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('ほかの人の飾りを押すと、その人のプレゼントが開き、シェアは出さない（SEASON-20）', async ({
	page,
}) => {
	await open(page, 25, 40);
	await page.getByLabel('プレゼントの手紙を開けたことにする').check();
	const group = page.getByRole('group', { name: /皆さんの飾り/ });

	// 選ばれなかった人の視点。個別の文面のある人。
	await group
		.getByRole('button', { name: 'ひと3さんの飾り（押すとプレゼントを開きます）' })
		.click();
	let dialog = page.getByRole('dialog', { name: 'ひと3さんへのクリスマスプレゼント' });
	await expect(dialog.getByRole('heading', { name: '資格試験に合格' })).toBeVisible();
	for (const name of ['Nagiでシェア', 'Blueskyでシェア', 'Xでシェア', 'リンクをコピー'])
		await expect(dialog.getByRole('button', { name })).toHaveCount(0);
	await dialog.getByRole('button', { name: '閉じる' }).click();
	// 個別の文面が無い人は定型文。
	await group
		.getByRole('button', { name: 'ひと0さんの飾り（押すとプレゼントを開きます）' })
		.click();
	dialog = page.getByRole('dialog', { name: 'ひと0さんへのクリスマスプレゼント' });
	await expect(
		dialog.getByRole('heading', { name: '12月のNagiで、いっしょに過ごせたこと' }),
	).toBeVisible();
	await dialog.getByRole('button', { name: '閉じる' }).click();

	// ミュートした相手の飾りは名前のない光で、押せない。
	await page.getByLabel('ひと0をミュートした相手にする').check();
	await expect(group.getByRole('button', { name: /ひと0さん/ })).toHaveCount(0);
	await expect(group.locator('.quiet')).toHaveCount(1);
	await page.getByLabel('ひと0をミュートした相手にする').uncheck();

	// 選ばれた人の視点でも、ほかの人のプレゼントを開ける。番号付きの飾りはその日のカード。
	await page.getByLabel('自分を7日のカードに選ばれた人にする').check();
	await group
		.getByRole('button', { name: 'ひと3さんの飾り（押すとプレゼントを開きます）' })
		.click();
	await expect(
		page.getByRole('dialog', { name: 'ひと3さんへのクリスマスプレゼント' }),
	).toBeVisible();
	await page.getByRole('button', { name: '閉じる' }).click();
	await page
		.locator('.tree-box')
		.getByRole('button', { name: /12月2日/ })
		.click();
	await expect(page.getByRole('dialog', { name: /12月2日/ })).toBeVisible();
	await page.getByRole('button', { name: '閉じる' }).click();

	// ゲストも、ほかの人の飾りからその人のプレゼントを開ける。シェアと公開URLの値は出ない。
	await page.getByLabel('ゲストとして見る').check();
	await page.getByLabel('ひと0をミュートした相手にする').check();
	// ゲストにはミュートが無いので、ひと0も名前とプレゼントが出る。
	await group
		.getByRole('button', { name: 'ひと0さんの飾り（押すとプレゼントを開きます）' })
		.click();
	dialog = page.getByRole('dialog', { name: 'ひと0さんへのクリスマスプレゼント' });
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: '閉じる' }).click();
	await group
		.getByRole('button', { name: 'ひと3さんの飾り（押すとプレゼントを開きます）' })
		.click();
	dialog = page.getByRole('dialog', { name: 'ひと3さんへのクリスマスプレゼント' });
	await expect(dialog.getByRole('heading', { name: '資格試験に合格' })).toBeVisible();
	await expect(dialog.getByRole('button', { name: /シェア|リンクをコピー/ })).toHaveCount(0);
	expect(await page.content()).not.toContain('devPresentToken');
	await expect(page.getByRole('button', { name: 'プレゼントを見る' })).toHaveCount(0);
});

test('重なった飾りでは、自分の飾りを手前に出す（SEASON-19）', async ({ page }) => {
	await open(page, 25, 200);
	await page.getByLabel('プレゼントの手紙を開けたことにする').check();
	const mine = page.locator('.layer .mine');
	await mine.scrollIntoViewIfNeeded();
	// 点灯の演出が終わってから見る。
	await page.waitForTimeout(1500);
	const box = (await mine.boundingBox())!;
	const top = await page.evaluate(
		([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.className ?? '',
		[box.x + box.width / 2, box.y + box.height / 2],
	);
	expect(top).toContain('mine');
});

test('選ばれた人は、自分の日の飾りを押すとカード、「自分の飾りを見る」でその飾りを示す（SEASON-19）', async ({
	page,
}) => {
	await open(page, 25, 40);
	await page.getByLabel('自分を7日のカードに選ばれた人にする').check();
	const group = page.getByRole('group', { name: /皆さんの飾り/ });
	await expect(group.locator('.mine')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'プレゼントを見る' })).toHaveCount(0);
	await page.getByRole('button', { name: '自分の飾りを見る' }).click();
	await expect(page.getByRole('tooltip')).toContainText('あなたの飾り');
	await expect(page.locator('.tree-box > .ornament.spotlight')).toHaveCount(1);
	await page
		.locator('.tree-box')
		.getByRole('button', { name: /12月7日/ })
		.click();
	await expect(page.getByRole('dialog', { name: /12月7日/ })).toBeVisible();
});

test('ゲストにもアバターと名前を見せ、自分の飾りやプレゼントの操作は出さない（SEASON-19）', async ({
	page,
}) => {
	await open(page, 25, 10);
	await page.getByLabel('カードに選ばれた人もみんなの飾りの対象者に入れる').uncheck();
	await page.getByLabel('ゲストとして見る').check();
	const group = page.getByRole('group', { name: /皆さんの飾り/ });
	await expect(group.locator('.face')).toHaveCount(10);
	await expect(group.locator('.mine')).toHaveCount(0);
	await group.getByRole('button', { name: /ひと0さんの飾り/ }).hover();
	await expect(page.getByRole('tooltip')).toContainText('ひと0');
	// 古い AppView のゲスト向けの応答は位置だけなので、押せない光の点にする。
	await page.getByLabel('ほかの人の飾りにプレゼントを付ける').uncheck();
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
