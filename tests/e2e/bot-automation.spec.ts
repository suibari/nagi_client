import { expect, test, type Page } from '@playwright/test';

// PROFILE-23・UI-28・RADIO-05: botたんの自動機能のスイッチ。
type Switches = Record<string, boolean>;
type Stored = { featureSwitches?: Switches };
const required = { readPositions: [], emojiFavorites: [], feedTabs: [] };
const ALL_ON: Switches = {
	activityAnalysis: true,
	drawingGift: true,
	postAssist: true,
	autoReaction: true,
	radio: true,
	spacesBadge: true,
	videoSelection: true,
	homeDigest: true,
};

async function open(page: Page, stored: Stored, options: { failPut?: boolean } = {}) {
	const saved: unknown[] = [];
	const radioReads: string[] = [];
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', async (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop() ?? '';
		if (method === 'com.suibari.nagi.getPreferences')
			return route.fulfill({ json: { ...required, ...stored } });
		if (method === 'com.suibari.nagi.putPreferences') {
			const body = route.request().postDataJSON() as Stored;
			saved.push(body);
			if (options.failPut) return route.fulfill({ status: 500, json: { error: 'InternalError' } });
			stored = {
				...stored,
				featureSwitches: { ...stored.featureSwitches, ...body.featureSwitches },
			};
			return route.fulfill({ json: { ...required, ...stored } });
		}
		if (/getRadio/.test(method)) radioReads.push(method);
		return route.fulfill({
			json: { items: [], folders: [], uris: [], drafts: [], tracks: [], hasMore: false },
		});
	});
	await page.goto('/dev/e2e/bot-automation');
	await expect(page.getByRole('link', { name: 'Open radio' })).toBeVisible({ timeout: 20_000 });
	return { saved, radioReads };
}

test('turns off one switch at a time and saves only that switch', async ({ page }) => {
	const { saved } = await open(page, { featureSwitches: ALL_ON });
	await page.getByRole('link', { name: 'Open bot automation settings' }).click();
	const gift = page.getByRole('switch', { name: 'プレゼントお絵描き' });
	await expect(gift).toHaveAttribute('aria-checked', 'true');
	for (const name of [
		'自動リアクション',
		'おたすけbotたん',
		'botたんラジオ',
		'動画に選ばれる',
		'おるすばんbotたん',
	])
		await expect(page.getByRole('switch', { name })).toHaveAttribute('aria-checked', 'true');
	// 依頼のお絵描きは止まらないことを、切り替えより前に示す。
	await expect(page.getByText('お絵描きを頼んだときは、止めていても描きます。')).toBeVisible();

	await gift.click();
	await expect.poll(() => saved).toEqual([{ featureSwitches: { drawingGift: false } }]);
	await expect(gift).toHaveAttribute('aria-checked', 'false');
	await expect(page.getByRole('switch', { name: '自動リアクション' })).toHaveAttribute(
		'aria-checked',
		'true',
	);
});

test('turning off Radio removes it from the menu, and /radio shows only the notice', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const { saved, radioReads } = await open(page, { featureSwitches: ALL_ON });
	await page.getByRole('link', { name: 'Open bot automation settings' }).click();
	await page.getByRole('switch', { name: 'botたんラジオ' }).click();
	await expect.poll(() => saved).toEqual([{ featureSwitches: { radio: false } }]);

	await page.getByRole('button', { name: 'メニュー' }).click();
	const sheet = page.getByRole('dialog', { name: 'メニュー' });
	await expect(sheet.getByRole('link', { name: 'ゼンカツ！' })).toBeVisible();
	await expect(sheet.getByRole('link', { name: 'ラジオ' })).toHaveCount(0);
	await page.keyboard.press('Escape');

	const before = radioReads.length;
	await page.goto('/dev/e2e/bot-automation');
	await page.getByRole('link', { name: 'Open radio' }).click();
	await expect(page.getByRole('heading', { name: 'botたんラジオを止めています' })).toBeVisible();
	expect(radioReads.slice(before).filter((method) => method.endsWith('getRadioHistory'))).toEqual(
		[],
	);
	await page.getByRole('link', { name: 'botたんの自動機能の設定を開く' }).click();
	await expect(page).toHaveURL(/\/settings\/bot-automation$/);
	await expect(page.getByRole('switch', { name: 'botたんラジオ' })).toHaveAttribute(
		'aria-checked',
		'false',
	);
});

test('reverts the switch when saving fails', async ({ page }) => {
	await open(page, { featureSwitches: ALL_ON }, { failPut: true });
	await page.getByRole('link', { name: 'Open bot automation settings' }).click();
	const toggle = page.getByRole('switch', { name: '動画に選ばれる' });
	await toggle.click();
	await expect(page.getByRole('alert')).toHaveText(
		'設定を保存できませんでした。もう一度お試しください。',
	);
	await expect(toggle).toHaveAttribute('aria-checked', 'true');
});

test('disables the switches the AppView does not know yet', async ({ page }) => {
	await open(page, { featureSwitches: { activityAnalysis: true } });
	await page.getByRole('link', { name: 'Open bot automation settings' }).click();
	await expect(page.getByRole('switch', { name: 'プレゼントお絵描き' })).toBeDisabled();
	await expect(page.getByText('まだ使えない設定があります。')).toBeVisible();
	// 読めないあいだはメニューから外さない。
	await page.goto('/dev/e2e/bot-automation');
	await page.getByRole('link', { name: 'Open radio' }).click();
	await expect(page.getByRole('heading', { name: 'botたんラジオを止めています' })).toHaveCount(0);
});
