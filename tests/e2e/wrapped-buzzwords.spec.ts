import { expect, test } from '@playwright/test';

// 全肯定流行語大賞（SEASON-25）。開発用デモページの見本で、表示・数字を出さないこと・出さない場合を確かめる。
test.use({ locale: 'ja-JP' });

test('大賞とノミネートを一言つきで表示し、回数は出さない', async ({ page }) => {
	await page.goto('/dev/wrapped');
	const section = page.locator('section', {
		has: page.getByRole('heading', { name: '全肯定流行語大賞' }),
	});
	await expect(section).toBeVisible();
	await expect(section.getByText('大賞', { exact: true })).toBeVisible();
	await expect(section.getByText('「ぬか床」', { exact: true })).toBeVisible();
	await expect(section.getByText(/大賞に選んだよ/)).toBeVisible();
	// 一言の話し手は botたんのアバター画像（汎用アイコンではない）。
	const avatar = section.locator('.say img');
	await expect(avatar).toHaveAttribute(
		'src',
		/did:plc:qcwhrvzx6wmi5hz775uyi6fh|did%3Aplc%3Aqcwhrvzx6wmi5hz775uyi6fh/,
	);
	await expect(avatar).toHaveJSProperty('complete', true);
	await expect
		.poll(() => avatar.evaluate((img: HTMLImageElement) => img.naturalWidth))
		.toBeGreaterThan(0);
	await expect(section.locator('.say .icon-mask, .say svg')).toHaveCount(0);
	await expect(section.getByText('ノミネート', { exact: true })).toHaveCount(2);
	await expect(section.getByText('「プリン会議」', { exact: true })).toBeVisible();
	await expect(section).not.toContainText(/\d+回|1位|\d/);
	// 頻度だけのワードクラウドは置き換えた。
	await expect(page.getByRole('heading', { name: 'よく使った言葉' })).toHaveCount(0);
});

test('大賞だけのときはノミネートを出さない', async ({ page }) => {
	await page.goto('/dev/wrapped?buzz=one');
	const section = page.locator('section', {
		has: page.getByRole('heading', { name: '全肯定流行語大賞' }),
	});
	await expect(section.getByText('「ぬか床」', { exact: true })).toBeVisible();
	await expect(section.getByText('ノミネート', { exact: true })).toHaveCount(0);
});

test('流行語大賞が無ければ欄ごと出さず、ほかの項目は出す', async ({ page }) => {
	await page.goto('/dev/wrapped?buzz=none');
	await expect(page.getByRole('heading', { name: 'よく使った絵文字' })).toBeVisible();
	await expect(page.getByRole('heading', { name: '全肯定流行語大賞' })).toHaveCount(0);
});

test('シェアした画面にも同じ大賞と一言を出す', async ({ page }) => {
	await page.goto('/dev/wrapped?view=shared');
	const section = page.locator('section', {
		has: page.getByRole('heading', { name: '全肯定流行語大賞' }),
	});
	await expect(section.getByText('「ぬか床」', { exact: true })).toBeVisible();
	await expect(section.getByText(/大賞に選んだよ/)).toBeVisible();
	await expect(page.getByRole('heading', { name: '週ごとの気分' })).toHaveCount(0);
});
