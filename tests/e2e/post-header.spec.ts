import { expect, test, type Page } from '@playwright/test';

// FEED-25: PC幅は1行（バッジだけ名前の下へ折り返す）、スマホ幅は2行。自分の投稿も同じ並び。
type Box = { left: number; right: number; top: number; bottom: number };
type Header = { meta: Box; name: Box; badges: Box | null; time: Box; timeLine: Box };

async function open(page: Page, width: number) {
	await page.setViewportSize({ width, height: 900 });
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => route.fulfill({ json: {} }));
	await page.goto('/dev/e2e/post-header');
	await expect(page.getByTestId('mine-badges').locator('.post-meta')).toBeVisible();
}

async function header(page: Page, key: string): Promise<Header> {
	return page
		.getByTestId(key)
		.locator('.post-meta')
		.evaluate((meta) => {
			const box = (element: Element | null) => {
				if (!element) return null;
				const { left, right, top, bottom } = element.getBoundingClientRect();
				return { left, right, top, bottom };
			};
			return {
				meta: box(meta)!,
				name: box(meta.querySelector('.meta-author-line > a'))!,
				badges: meta.querySelector('.badge') ? box(meta.querySelector('.meta-badges')) : null,
				time: box(meta.querySelector('time'))!,
				timeLine: box(meta.querySelector('.meta-time > :first-child'))!,
			};
		});
}

const sameLine = (a: Box, b: Box) => a.top < b.bottom && b.top < a.bottom;
const below = (a: Box, b: Box) => a.top >= b.bottom - 1;

for (const owner of ['other', 'mine']) {
	test(`PC幅では${owner === 'mine' ? '自分' : '他の人'}の投稿の見出しを1行に並べる`, async ({
		page,
	}) => {
		await open(page, 1280);
		const fits = await header(page, `${owner}-badges-only`);
		expect(sameLine(fits.name, fits.badges!)).toBe(true);
		expect(sameLine(fits.name, fits.time)).toBe(true);
		expect(fits.name.right).toBeLessThanOrEqual(fits.badges!.left);
		expect(fits.badges!.right).toBeLessThanOrEqual(fits.time.left);
		expect(fits.name.left - fits.meta.left).toBeLessThan(1);

		// 入りきらないときはバッジだけ名前の下へ回り、日時は名前の行に残る。
		const wrapped = await header(page, `${owner}-badges`);
		expect(sameLine(wrapped.name, wrapped.time)).toBe(true);
		expect(below(wrapped.badges!, wrapped.name)).toBe(true);
		expect(wrapped.badges!.left - wrapped.meta.left).toBeLessThan(1);
		expect(wrapped.name.right).toBeLessThanOrEqual(wrapped.time.left);
	});

	test(`スマホ幅では${owner === 'mine' ? '自分' : '他の人'}の投稿の見出しを2行に並べる`, async ({
		page,
	}) => {
		await open(page, 390);
		const stacked = await header(page, `${owner}-badges`);
		expect(below(stacked.badges!, stacked.name) || sameLine(stacked.name, stacked.badges!)).toBe(
			true,
		);
		expect(below(stacked.time, stacked.badges!)).toBe(true);
		expect(sameLine(stacked.timeLine, stacked.time)).toBe(true);
		// 自分の投稿も右寄せにせず、名前とラベルを左端からそろえる。
		expect(stacked.name.left - stacked.meta.left).toBeLessThan(1);
		expect(stacked.timeLine.left - stacked.meta.left).toBeLessThan(1);
		expect(stacked.timeLine.right).toBeLessThanOrEqual(stacked.time.left);
	});
}

test('PC幅でも長い表示名は省略し、日時と重ねない', async ({ page }) => {
	await open(page, 1280);
	const long = await header(page, 'other-long');
	expect(sameLine(long.name, long.time)).toBe(true);
	expect(long.name.right).toBeLessThanOrEqual(long.time.left);
	const truncated = await page
		.getByTestId('other-long')
		.locator('.meta-author-line > a')
		.evaluate((element) => element.scrollWidth > element.clientWidth);
	expect(truncated).toBe(true);
});
