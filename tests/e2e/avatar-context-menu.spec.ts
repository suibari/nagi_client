import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
});

async function mockXrpc(page: Page, { homeLimit = 200, muteStatus = 200 } = {}) {
	const mutes: unknown[] = [];
	const homeList: unknown[] = [];
	await page.route('**/xrpc/com.suibari.nagi.getMutes', (route) =>
		route.fulfill({ json: { actors: [], tags: [], contents: [] } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.getPrivateList', (route) =>
		route.fulfill({
			json: {
				members:
					homeLimit === 1 ? [{ did: 'did:plc:someone', handle: 'someone.nagi.example' }] : [],
				limit: homeLimit,
			},
		}),
	);
	await page.route('**/xrpc/com.suibari.nagi.setMute', async (route) => {
		mutes.push(route.request().postDataJSON());
		await route.fulfill(
			muteStatus === 200 ? { json: { muted: true } } : { status: muteStatus, json: {} },
		);
	});
	await page.route('**/xrpc/com.suibari.nagi.setPrivateListMember', async (route) => {
		homeList.push(route.request().postDataJSON());
		await route.fulfill({ json: route.request().postDataJSON() });
	});
	return { mutes, homeList };
}

const otherAvatar = (page: Page) => page.getByTestId('other-post').locator('a.avatar-link').first();

test('他人のアバターを右クリックしてミュートでき、プロフィールへは遷移しない（PROFILE-08）', async ({
	page,
}) => {
	const { mutes } = await mockXrpc(page);
	await page.goto('/dev/e2e/report');
	await otherAvatar(page).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'ミュートする' }).click();
	await expect(page.getByRole('status')).toHaveText('ミュートしました');
	expect(mutes).toEqual([{ subjectType: 'actor', subject: 'did:plc:report-other', muted: true }]);
	await expect(page).toHaveURL(/\/dev\/e2e\/report$/);
	await expect(page.getByRole('menu')).toBeHidden();
	await otherAvatar(page).click({ button: 'right' });
	await expect(page.getByRole('menuitem', { name: 'ミュート解除' })).toBeVisible();
});

test('アバターのメニューからホームに追加できる（PROFILE-08）', async ({ page }) => {
	const { homeList } = await mockXrpc(page);
	await page.goto('/dev/e2e/report');
	await otherAvatar(page).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'ホームに追加' }).click();
	await expect(page.getByRole('status')).toHaveText('ホームに追加しました');
	expect(homeList).toEqual([{ memberDid: 'did:plc:report-other', included: true }]);
	await expect(page.getByRole('menu')).toBeHidden();
	await otherAvatar(page).click({ button: 'right' });
	await expect(page.getByRole('menuitem', { name: 'ホームから外す' })).toBeVisible();
});

test('ホームリストが満杯なら追加を押せない（PROFILE-08）', async ({ page }) => {
	await mockXrpc(page, { homeLimit: 1 });
	await page.goto('/dev/e2e/report');
	await otherAvatar(page).click({ button: 'right' });
	await expect(page.getByRole('menuitem', { name: 'ホームに追加' })).toBeDisabled();
	await expect(page.getByRole('status')).toHaveText('追加できる人数の上限に達しています。');
});

test('保存に失敗したらメニューを開いたまま失敗を示す（PROFILE-08）', async ({ page }) => {
	await mockXrpc(page, { muteStatus: 500 });
	await page.goto('/dev/e2e/report');
	await otherAvatar(page).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'ミュートする' }).click();
	await expect(page.getByRole('status')).toHaveText(
		'ミュートを更新できませんでした。もう一度お試しください。',
	);
	await expect(page.getByRole('menuitem', { name: 'ミュートする' })).toBeEnabled();
});

test('自分とbotたんのアバターではメニューを出さない（PROFILE-08）', async ({ page }) => {
	await mockXrpc(page);
	await page.goto('/dev/e2e/report');
	await page.getByTestId('own-post').locator('a.avatar-link').first().click({ button: 'right' });
	await expect(page.getByRole('menu')).toHaveCount(0);
	await page.getByTestId('bot-post').locator('a.avatar-link').first().click({ button: 'right' });
	await expect(page.getByRole('menu')).toHaveCount(0);
});
