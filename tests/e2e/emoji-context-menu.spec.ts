import { expect, test, type Page } from '@playwright/test';

const did = 'did:plc:playwright-post-editor';
const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';
const otherEmoji = {
	uri: 'at://did:plc:emoji-maker/blue.moji.collection.item/neko',
	cid,
	did: 'did:plc:emoji-maker',
	name: ':neko:',
	url: '/api/emoji-asset/neko',
	mediaType: 'image/png',
};

async function mockXrpc(page: Page) {
	const reports: unknown[] = [];
	const mutes: unknown[] = [];
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
		}),
	);
	await page.route('**/xrpc/**', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const method = url.pathname.split('/').pop();
		const json = (body: unknown) =>
			route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
		if (method === 'com.suibari.nagi.setMute') {
			mutes.push(request.postDataJSON());
			await json({ muted: true });
			return;
		}
		if (method === 'com.suibari.nagi.createReport') {
			reports.push(request.postDataJSON());
			await json({});
			return;
		}
		if (method === 'com.atproto.repo.getRecord') {
			await json({
				uri: `at://${did}/com.suibari.nagi.post/playwright`,
				cid,
				value: {
					$type: 'com.suibari.nagi.post',
					text: '本文',
					createdAt: '2026-09-13T00:00:00.000Z',
				},
			});
			return;
		}
		if (method === 'com.suibari.nagi.getEmoji') {
			await json({ emoji: otherEmoji });
			return;
		}
		await json({ items: [], folders: [], uris: [], emojis: [], records: [], drafts: [] });
	});
	return { reports, mutes };
}

async function openPalette(page: Page) {
	await page.addInitScript(
		([emoji]) => {
			localStorage.setItem('nagi-locale', 'ja');
			localStorage.setItem('nagi:emoji-favorites:v1', JSON.stringify([]));
			localStorage.setItem(
				'nagi:reaction-usage:v2',
				JSON.stringify([
					{ kind: 'unicode', emoji: '😊', count: 3, lastUsedAt: 2 },
					{ kind: 'custom', emoji, count: 2, lastUsedAt: 1 },
				]),
			);
		},
		[otherEmoji],
	);
	await page.goto('/dev/e2e/post-edit');
	const fixture = page.getByTestId('post-edit-fixture');
	await fixture.getByRole('button', { name: 'その他の投稿操作' }).click();
	await fixture.getByRole('menuitem', { name: '編集' }).click();
	await fixture.getByRole('button', { name: '絵文字を挿入', exact: true }).click();
	return page.locator('.reaction-quick-picker');
}

test('絵文字を右クリックしてお気に入りに追加できる（EMOJI-06）', async ({ page }) => {
	await mockXrpc(page);
	const palette = await openPalette(page);
	await palette
		.locator('.reaction-quick-item', { hasText: '😊' })
		.first()
		.click({ button: 'right' });
	const menu = page.getByRole('menu');
	await expect(menu.getByRole('menuitem', { name: '通報' })).toHaveCount(0);
	await menu.getByRole('menuitem', { name: 'お気に入りに追加' }).click();
	await expect(menu).toHaveCount(0);
	await expect(palette.locator('.reaction-quick-favorites')).toContainText('😊');
	// 本文には挿入しない。
	await expect(page.getByTestId('post-edit-fixture').locator('.inline-edit')).not.toContainText(
		'😊',
	);

	await palette
		.locator('.reaction-quick-favorites .reaction-quick-item')
		.first()
		.click({ button: 'right' });
	await expect(page.getByRole('menuitem', { name: 'お気に入りから外す' })).toBeVisible();
});

test('他人のカスタム絵文字は右クリックから通報でき、絵文字ミュートが最初から選ばれている（MOD-08・MOD-06）', async ({
	page,
}) => {
	const { reports, mutes } = await mockXrpc(page);
	const palette = await openPalette(page);
	await palette
		.locator('.reaction-quick-item[aria-label*="neko"]')
		.first()
		.click({ button: 'right' });
	await page.getByRole('menuitem', { name: '通報' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('heading', { name: 'この絵文字を運営に伝える' })).toBeVisible();
	await expect(dialog.getByRole('checkbox', { name: /^絵文字ミュート/ })).toBeChecked();
	await dialog.getByLabel('不適切・センシティブ').check();
	await dialog.getByRole('button', { name: '送る' }).click();
	await expect(dialog.getByRole('heading', { name: '運営に届けました' })).toBeVisible();
	expect(reports).toEqual([{ subject: { emoji: otherEmoji.uri }, reason: 'sensitive' }]);
	await expect
		.poll(() => mutes)
		.toEqual([{ subjectType: 'emoji', subject: otherEmoji.uri, muted: true }]);
});
