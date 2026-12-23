import { expect, test, type Page } from '@playwright/test';

// PROFILE-22・UI-28・DIARY-13: アクティビティ解析を止めると、メニューから外し、/diary は案内だけを出す。
type DiaryDay = {
	manualTimezone?: string;
	startHour: number;
	current: { timezone: string; startHour: number };
};
type Stored = { featureSwitches?: { activityAnalysis?: boolean }; diaryDay?: DiaryDay };
type Put = Stored & { diaryDay?: { timezone: string | null; startHour: number } };
const diaryDay: DiaryDay = {
	manualTimezone: 'Asia/Tokyo',
	startHour: 22,
	current: { timezone: 'Asia/Tokyo', startHour: 22 },
};
const required = { readPositions: [], emojiFavorites: [], feedTabs: [] };

async function open(page: Page, stored: Stored, options: { failPut?: boolean } = {}) {
	const saved: unknown[] = [];
	const diaryReads: string[] = [];
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', async (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop() ?? '';
		// 起動時の同期は既読位置などの必須の項目を読むので、AppView と同じく空で返す。
		if (method === 'com.suibari.nagi.getPreferences')
			return route.fulfill({ json: { ...required, ...stored } });
		if (method === 'com.suibari.nagi.putPreferences') {
			const body = route.request().postDataJSON() as Put;
			saved.push(body);
			if (options.failPut) return route.fulfill({ status: 500, json: { error: 'InternalError' } });
			stored = {
				...stored,
				featureSwitches: { ...stored.featureSwitches, ...body.featureSwitches },
				...(body.diaryDay && {
					diaryDay: {
						manualTimezone: body.diaryDay.timezone ?? undefined,
						startHour: body.diaryDay.startHour,
						current: { timezone: 'Asia/Tokyo', startHour: body.diaryDay.startHour },
					},
				}),
			};
			return route.fulfill({ json: { ...required, ...stored } });
		}
		// メニューの点のための年表の取得は数えない（起動直後、止めているかを読む前に走る）。
		if (/getDiaries|getMoods|getWrapped/.test(method)) diaryReads.push(method);
		return route.fulfill({
			json: { items: [], folders: [], uris: [], drafts: [], hasMore: false },
		});
	});
	await page.goto('/dev/e2e/activity-analysis');
	await expect(page.getByRole('link', { name: 'Open diary deep link' })).toBeVisible({
		timeout: 20_000,
	});
	return { saved, diaryReads };
}

const sideNav = (page: Page) => page.locator('.sidebar-left .side-nav');

test('hides Activity from the menu and shows only the notice on /diary while paused', async ({
	page,
}) => {
	const { diaryReads } = await open(page, { featureSwitches: { activityAnalysis: false } });
	await expect(sideNav(page).getByRole('link', { name: 'ゼンカツ！' })).toBeVisible();
	await expect(sideNav(page).getByRole('link', { name: 'アクティビティ' })).toHaveCount(0);

	await page.getByRole('link', { name: 'Open diary deep link' }).click();
	await expect(
		page.getByRole('heading', { name: 'アクティビティ解析を止めています' }),
	).toBeVisible();
	await expect(page.getByRole('tablist')).toHaveCount(0);
	expect(diaryReads).toEqual([]);
	await page.getByRole('link', { name: 'アクティビティ解析の設定を開く' }).click();
	await expect(page).toHaveURL(/\/settings\/activity-analysis$/);
	await expect(page.getByRole('switch', { name: 'アクティビティ解析を使う' })).toHaveAttribute(
		'aria-checked',
		'false',
	);
});

test('pauses from the settings and removes the menu item right away', async ({ page }) => {
	const { saved } = await open(page, { featureSwitches: { activityAnalysis: true }, diaryDay });
	await expect(sideNav(page).getByRole('link', { name: 'アクティビティ' })).toBeVisible();
	await page.getByRole('link', { name: 'Open activity analysis settings' }).click();
	const toggle = page.getByRole('switch', { name: 'アクティビティ解析を使う' });
	await expect(toggle).toHaveAttribute('aria-checked', 'true');
	await expect(
		page.getByText('止めているあいだに書いた投稿は、再開した後も解析しません。'),
	).toBeVisible();

	// PROFILE-24: 日記を書く時間は、使っているあいだだけこの画面で直接設定する。
	const diaryTime = page.getByRole('heading', { name: '日記を書く時間' });
	const startHour = page.getByRole('combobox', { name: '1日の区切り' });
	await expect(diaryTime).toBeVisible();
	await expect(page.getByRole('link', { name: /日記を書く時間/ })).toHaveCount(0);
	await expect(startHour).toHaveValue('22');

	await toggle.click();
	await expect.poll(() => saved).toEqual([{ featureSwitches: { activityAnalysis: false } }]);
	await expect(toggle).toHaveAttribute('aria-checked', 'false');
	await expect(page.getByRole('status')).toHaveText('アクティビティ解析を止めています。');
	await expect(sideNav(page).getByRole('link', { name: 'アクティビティ' })).toHaveCount(0);
	await expect(diaryTime).toHaveCount(0);
	await expect(startHour).toHaveCount(0);

	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-checked', 'true');
	await expect(sideNav(page).getByRole('link', { name: 'アクティビティ' })).toBeVisible();
	await expect(diaryTime).toBeVisible();
	await startHour.selectOption('23');
	await page.getByRole('button', { name: '保存' }).click();
	await expect
		.poll(() => saved.at(-1))
		.toEqual({ diaryDay: { timezone: 'Asia/Tokyo', startHour: 23 } });
	await expect(page.getByRole('status').filter({ hasText: 'botたんに伝えました。' })).toBeVisible();
	await expect(page).toHaveURL(/\/settings\/activity-analysis$/);
});

test('sends the old diary settings URL to the activity analysis settings', async ({ page }) => {
	await open(page, { featureSwitches: { activityAnalysis: true }, diaryDay });
	await page.getByRole('link', { name: 'Open legacy diary settings' }).click();
	await expect(page).toHaveURL(/\/settings\/activity-analysis$/);
	await expect(page.getByRole('combobox', { name: '1日の区切り' })).toHaveValue('22');
});

test('reverts the switch when saving fails', async ({ page }) => {
	await open(page, { featureSwitches: { activityAnalysis: true } }, { failPut: true });
	await page.getByRole('link', { name: 'Open activity analysis settings' }).click();
	const toggle = page.getByRole('switch', { name: 'アクティビティ解析を使う' });
	await toggle.click();
	await expect(page.getByRole('alert')).toHaveText(
		'アクティビティ解析の設定を保存できませんでした。もう一度お試しください。',
	);
	await expect(toggle).toHaveAttribute('aria-checked', 'true');
	await expect(sideNav(page).getByRole('link', { name: 'アクティビティ' })).toBeVisible();
});

test('disables the switch and keeps the menu when the AppView has no switches', async ({
	page,
}) => {
	await open(page, {});
	await expect(sideNav(page).getByRole('link', { name: 'アクティビティ' })).toBeVisible();
	await page.getByRole('link', { name: 'Open activity analysis settings' }).click();
	await expect(page.getByRole('switch', { name: 'アクティビティ解析を使う' })).toBeDisabled();
	// 日記を書く時間も未対応なので、同じ案内が2つ並ぶ。
	await expect(page.getByText('この設定はまだ使えません。')).toHaveCount(2);
	await expect(page.getByRole('heading', { name: '日記を書く時間' })).toBeVisible();
});

test('hides Activity from the mobile menu while paused', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await open(page, { featureSwitches: { activityAnalysis: false } });
	await page.getByRole('button', { name: 'メニュー' }).click();
	const sheet = page.getByRole('dialog', { name: 'メニュー' });
	await expect(sheet.getByRole('link', { name: 'ゼンカツ！' })).toBeVisible();
	await expect(sheet.getByRole('link', { name: 'アクティビティ' })).toHaveCount(0);
});
