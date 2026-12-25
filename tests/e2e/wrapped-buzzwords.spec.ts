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

const buzzSection = (page: import('@playwright/test').Page) =>
	page.locator('section', { has: page.getByRole('heading', { name: '全肯定流行語大賞' }) });

/** リンクが容器の内側にあり、右端が容器の内容の右端にそろい、選評より下にあること。 */
async function expectRightAligned(
	link: import('@playwright/test').Locator,
	box: import('@playwright/test').Locator,
) {
	const r = await link.evaluate(
		(a, boxEl) => {
			const b = (boxEl as HTMLElement).getBoundingClientRect();
			const s = getComputedStyle(boxEl as HTMLElement);
			const l = a.getBoundingClientRect();
			const prev = (a.previousElementSibling as HTMLElement).getBoundingClientRect();
			return {
				inside: l.left >= b.left && l.right <= b.right && l.top >= b.top && l.bottom <= b.bottom,
				rightGap: Math.abs(
					b.right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth) - l.right,
				),
				below: l.top >= prev.bottom,
			};
		},
		await box.elementHandle(),
	);
	expect(r.inside).toBe(true);
	expect(r.rightGap).toBeLessThan(1);
	expect(r.below).toBe(true);
}

test('代表ポストのある言葉は、選評の後ろに右寄せで「元のポストを見る」リンクを添える', async ({
	page,
}) => {
	await page.goto('/dev/wrapped');
	const section = buzzSection(page);
	// 言葉そのものはリンクにしない。
	await expect(section.locator('.term a')).toHaveCount(0);
	await expect(section.getByRole('link')).toHaveCount(3);
	await expect(section.getByRole('link', { name: '元のポストを見る' })).toHaveCount(3);
	const grand = section.locator('.grand').getByRole('link');
	await expect(grand).toHaveText('元のポストを見る');
	await expect(grand).toHaveAccessibleName('「ぬか床」の元のポストを見る');
	await expect(grand).toHaveAttribute('href', '/thread/did:plc:wrapped-preview/3lnukadoko000');
	await expect(grand).not.toHaveAttribute('target', /.+/);
	await expect(grand).toHaveCSS('text-decoration-line', 'underline');
	await expect(
		section.getByRole('link', { name: '「プリン会議」の元のポストを見る' }),
	).toHaveAttribute('href', '/thread/did:plc:wrapped-preview/3lpurinkaigi0');
	await expect(
		section.getByRole('link', { name: '「それな〜」の元のポストを見る' }),
	).toHaveAttribute('href', '/thread/did:plc:wrapped-preview/3lsorenaaaaa0');
	// 大賞は botたんの吹き出しの外、吹き出しの直下で大賞エリアの中に右寄せで置く。言葉の直後には置かない。
	await expect(section.locator('.grand .term + a.post-link')).toHaveCount(0);
	await expect(section.locator('.say a.post-link')).toHaveCount(0);
	await expect(section.locator('.grand > .say + a.post-link')).toHaveCount(1);
	await expectRightAligned(grand, section.locator('.grand'));
	// ノミネートは選評（地の文）の後ろに、カードの中で右寄せで置く。
	const nominee = section.locator('.nominees li').first();
	await expect(nominee.locator('.term + a.post-link')).toHaveCount(0);
	await expect(nominee.locator('.comment + a.post-link')).toHaveCount(1);
	await expectRightAligned(nominee.locator('a.post-link'), nominee);
	await expect(section).not.toContainText(/\d/);
	await grand.click();
	await expect(page).toHaveURL(/\/thread\/did:plc:wrapped-preview\/3lnukadoko000$/);
});

test('代表ポストの無い旧結果は、リンクを出さず言葉も文字だけで出す', async ({ page }) => {
	await page.goto('/dev/wrapped?buzz=legacy');
	const section = buzzSection(page);
	await expect(section.getByText('「ぬか床」', { exact: true })).toBeVisible();
	await expect(section.getByText('「プリン会議」', { exact: true })).toBeVisible();
	await expect(section.getByRole('link')).toHaveCount(0);
	await expect(section.getByText('元のポストを見る')).toHaveCount(0);
});

test('シェアした画面・プレビューでも「元のポストを見る」リンクを添える', async ({ page }) => {
	for (const url of ['/dev/wrapped?view=shared', '/dev/wrapped?preview=1']) {
		await page.goto(url);
		const section = buzzSection(page);
		await expect(section.locator('.term a')).toHaveCount(0);
		await expect(
			section.getByRole('link', { name: '「ぬか床」の元のポストを見る' }),
		).toHaveAttribute('href', '/thread/did:plc:wrapped-preview/3lnukadoko000');
	}
});

test.describe('英語表示', () => {
	test.use({ locale: 'en-US' });
	test('リンクの文言と読み上げを英語にする', async ({ page }) => {
		await page.goto('/dev/wrapped?view=shared');
		const section = page.locator('section', {
			has: page.getByRole('heading', { name: 'Feel-Good Word of the Year' }),
		});
		const link = section.locator('.grand').getByRole('link');
		await expect(link).toHaveText('See the original post');
		await expect(link).toHaveAccessibleName('See the original post for 「ぬか床」');
	});
});
