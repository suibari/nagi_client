import { expect, test, type Page } from '@playwright/test';

const EMOJI_URI = 'at://did:plc:emoji-maker/blue.moji.collection.item/neko';

async function mock(page: Page) {
	const calls: { method: string; body: unknown }[] = [];
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', 'ja');
		localStorage.setItem('nagi:emoji-favorites:v1', JSON.stringify([]));
	});
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
		}),
	);
	await page.route('**/xrpc/**', async (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop() ?? '';
		const body = route.request().postData() ? route.request().postDataJSON() : undefined;
		calls.push({ method, body });
		await route.fulfill({ json: method.endsWith('createReport') ? {} : { muted: true } });
	});
	return calls;
}

const reactionButton = (page: Page, emoji: RegExp) =>
	page.getByTestId('other-post').getByRole('button', { name: emoji });

test('投稿に付いた他人のカスタム絵文字のリアクションを右クリックしてお気に入りに追加できる（EMOJI-06）', async ({
	page,
}) => {
	const calls = await mock(page);
	await page.goto('/dev/e2e/report');
	await reactionButton(page, /neko/).click({ button: 'right' });
	const menu = page.getByRole('menu');
	await expect(menu.getByRole('menuitem', { name: '通報' })).toBeVisible();
	await menu.getByRole('menuitem', { name: 'お気に入りに追加' }).click();
	await expect(menu).toHaveCount(0);
	// リアクションの付け外しはしない。
	expect(calls.some((call) => /putRecord|createRecord|deleteRecord/.test(call.method))).toBe(false);
	// お気に入りはアカウント別のキー（v2）に保存される。
	const saved = await page.evaluate(() =>
		Object.keys(localStorage)
			.filter((key) => key.startsWith('nagi:emoji-favorites:v2'))
			.map((key) => localStorage.getItem(key))
			.join(''),
	);
	expect(saved).toContain(EMOJI_URI);

	await reactionButton(page, /neko/).click({ button: 'right' });
	await expect(page.getByRole('menuitem', { name: 'お気に入りから外す' })).toBeVisible();
});

test('リアクションの絵文字から絵文字そのものを通報できる', async ({ page }) => {
	const calls = await mock(page);
	await page.goto('/dev/e2e/report');
	await reactionButton(page, /neko/).click({ button: 'right' });
	await page.getByRole('menuitem', { name: '通報' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('heading', { name: 'この絵文字を運営に伝える' })).toBeVisible();
	await dialog.getByLabel('不適切・センシティブ').check();
	await dialog.getByRole('button', { name: '送る' }).click();
	await expect(dialog.getByRole('heading', { name: '運営に届けました' })).toBeVisible();
	expect(calls.find((call) => call.method.endsWith('createReport'))?.body).toEqual({
		subject: { emoji: EMOJI_URI },
		reason: 'sensitive',
	});
});

test('Unicode 絵文字のリアクションには通報を出さず、送り手の通報も置かない', async ({ page }) => {
	await mock(page);
	await page.goto('/dev/e2e/report');
	await reactionButton(page, /🎉/).click({ button: 'right' });
	const menu = page.getByRole('menu');
	await expect(menu.getByRole('menuitem', { name: 'お気に入りに追加' })).toBeVisible();
	await expect(menu.getByRole('menuitem', { name: '通報' })).toHaveCount(0);
	await expect(menu.getByRole('menuitem', { name: '絵文字ミュート' })).toHaveCount(0);
	await expect(menu.getByRole('menuitem', { name: /リアクション/ })).toHaveCount(0);
});

test('リアクションのメニューから確認なしで絵文字ミュートでき、名前も含めて消える（EMOJI-07）', async ({
	page,
}) => {
	const calls = await mock(page);
	await page.goto('/dev/e2e/report');
	await reactionButton(page, /neko/).click({ button: 'right' });
	const menu = page.getByRole('menu');
	await menu.getByRole('menuitem', { name: '絵文字ミュート' }).click();
	await expect(menu.getByRole('status')).toHaveText('絵文字ミュートしました');
	await expect(reactionButton(page, /neko/)).toHaveCount(0);
	await expect(page.getByTestId('other-post').getByText(':neko:')).toHaveCount(0);
	await expect(reactionButton(page, /🎉/)).toBeVisible();
	await expect(menu).toHaveCount(0);
	expect(calls.some((call) => call.method.endsWith('setMute'))).toBe(true);
	expect(calls.some((call) => call.method.endsWith('createReport'))).toBe(false);
});

test('全体非表示の絵文字は、自分が付けたリアクションでも名前を含めて出さない（MOD-07）', async ({
	page,
}) => {
	await mock(page);
	await page.goto('/dev/e2e/report');
	await expect(reactionButton(page, /🎉/)).toBeVisible();
	await expect(reactionButton(page, /okotta/)).toHaveCount(0);
	await expect(page.getByTestId('other-post').getByText(':okotta:')).toHaveCount(0);
});

test('タッチの長押しでメニューを開き、離してもリアクションを付け外ししない', async ({
	browser,
}) => {
	const context = await browser.newContext({
		hasTouch: true,
		isMobile: true,
		viewport: { width: 390, height: 800 },
	});
	const page = await context.newPage();
	const calls = await mock(page);
	await page.goto('/dev/e2e/report');
	const box = await reactionButton(page, /🎉/).boundingBox();
	if (!box) throw new Error('reaction button is not visible');
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	const cdp = await context.newCDPSession(page);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
	await page.waitForTimeout(700);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await expect(page.getByRole('menu')).toBeVisible();
	await page.waitForTimeout(300);
	expect(calls.some((call) => /putRecord|createRecord|deleteRecord/.test(call.method))).toBe(false);
	await context.close();
});

test('通報時に絵文字ミュートすると、リアクションから名前も含めて消える（MOD-06）', async ({
	page,
}) => {
	let reported = false;
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
		}),
	);
	await page.route('**/xrpc/**', async (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop() ?? '';
		if (method.endsWith('createReport')) reported = true;
		if (method.endsWith('getMutes'))
			return route.fulfill({
				json: {
					actors: [],
					tags: [],
					contents: reported
						? [{ subjectType: 'emoji', subject: EMOJI_URI, createdAt: '2026-12-04T00:00:00Z' }]
						: [],
				},
			});
		await route.fulfill({ json: method.endsWith('createReport') ? {} : { muted: true } });
	});
	await page.goto('/dev/e2e/report');
	await reactionButton(page, /neko/).click({ button: 'right' });
	await page.getByRole('menuitem', { name: '通報' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('checkbox', { name: /^絵文字ミュート/ })).toBeChecked();
	await dialog.getByLabel('不適切・センシティブ').check();
	await dialog.getByRole('button', { name: '送る' }).click();
	await expect(dialog.getByRole('heading', { name: '運営に届けました' })).toBeVisible();
	await expect(reactionButton(page, /neko/)).toHaveCount(0);
	await expect(page.getByTestId('other-post').getByText(':neko:')).toHaveCount(0);
	await expect(reactionButton(page, /🎉/)).toBeVisible();
});
