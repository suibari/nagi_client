import { expect, test, type Page, type Route } from '@playwright/test';
import { expectNoStatusLink, expectStatusLink } from './fixtures/service-status';

// 下書きの復元中の表示と失敗（POST-15）。`getDraft` の応答を手で返し、復元中の状態を観察する。
test.use({ locale: 'ja-JP' });

const draft = {
	id: 'saved-draft',
	text: '復元する下書きの本文',
	mentions: [],
	emojis: [],
	linkCards: [],
	dismissedUrls: [],
	createdAt: '2026-12-18T00:00:00.000Z',
	updatedAt: '2026-12-18T00:00:00.000Z',
};
const other = { ...draft, id: 'other-draft', text: 'もう一つの下書き' };

type Reply = 'ok' | 'unavailable';

async function setup(
	page: Page,
	options: { theme?: 'light' | 'dark'; deleteFails?: boolean } = {},
) {
	const pending: ((reply: Reply) => Promise<void>)[] = [];
	const deleted: string[] = [];
	let entries = [draft, other];
	await page.route('**/xrpc/**', async (route: Route) => {
		const request = route.request();
		const url = new URL(request.url());
		const method = url.pathname.split('/').pop();
		const json = (body: unknown) => route.fulfill({ json: body });
		if (method === 'com.suibari.nagi.getDrafts')
			return json({ drafts: entries.map((d) => ({ ...d, linkCardCount: 0 })), limit: 30 });
		if (method === 'com.suibari.nagi.getDraft') {
			const id = url.searchParams.get('id');
			// 応答はテストが決めるまで返さない。
			pending.push((reply) =>
				reply === 'ok'
					? json(entries.find((d) => d.id === id))
					: route.fulfill({ status: 503, json: { error: 'ServiceUnavailable' } }),
			);
			return;
		}
		if (method === 'com.suibari.nagi.deleteDraft') {
			if (options.deleteFails)
				return route.fulfill({ status: 503, json: { error: 'ServiceUnavailable' } });
			const id = request.postDataJSON().id;
			deleted.push(id);
			entries = entries.filter((d) => d.id !== id);
			return json({ deleted: true });
		}
		return json({ items: [], folders: [], uris: [], drafts: [] });
	});
	await page.addInitScript((theme) => {
		localStorage.setItem('nagi-locale', 'ja');
		if (theme) localStorage.setItem('nagi-theme', theme);
	}, options.theme ?? null);
	await page.goto('/dev/e2e/post-assist');
	await page.getByRole('button', { name: 'ポストモーダルを開く' }).click();
	await expect(page.locator('.post-modal')).toBeVisible();
	const reply = async (value: Reply) => {
		await expect.poll(() => pending.length).toBeGreaterThan(0);
		await pending.shift()!(value);
	};
	return { reply, deleted };
}

const editor = (page: Page) => page.locator('.post-modal .cm-content');
const dialog = (page: Page) => page.getByRole('dialog', { name: '下書き' });
const row = (page: Page, text: string) => page.locator('.draft-item').filter({ hasText: text });
const restoreButton = (page: Page, text: string) =>
	row(page, text).getByRole('button', { name: '復元', exact: true });

async function openList(page: Page) {
	await page.getByRole('button', { name: '下書き一覧', exact: true }).click();
	await expect(row(page, draft.text)).toBeVisible();
}

test('復元中は押した行に表示し、ほかの操作と閉じる操作を受け付けない', async ({ page }) => {
	const { reply, deleted } = await setup(page);
	await openList(page);
	await restoreButton(page, draft.text).click();

	const status = row(page, draft.text).getByRole('status');
	await expect(status).toHaveText('下書きを復元しています…');
	await expect(row(page, other.text).getByRole('status')).toHaveCount(0);
	await expect(restoreButton(page, draft.text)).toBeDisabled();
	await expect(restoreButton(page, other.text)).toBeDisabled();
	await expect(row(page, other.text).getByRole('button', { name: '下書きを削除' })).toBeDisabled();
	await expect(page.getByRole('button', { name: '現在の内容を下書きに保存' })).toBeDisabled();
	await expect(page.getByRole('button', { name: '下書き一覧を閉じる' })).toBeDisabled();

	await page.keyboard.press('Escape');
	await page.locator('.draft-backdrop').click({ position: { x: 4, y: 4 } });
	await expect(dialog(page)).toBeVisible();
	await expect(page.locator('.post-modal')).toBeVisible();

	await reply('ok');
	await expect(dialog(page)).toHaveCount(0);
	await expect(editor(page)).toHaveText(draft.text);
	expect(deleted).toEqual([draft.id]);
	// 復元が終われば、投稿画面はまた閉じられる。
	await page.keyboard.press('Escape');
	await expect(page.locator('.post-modal')).toBeHidden();
});

test('失敗したら表示を止めて理由を出し、もう一度復元できる', async ({ page }) => {
	const { reply, deleted } = await setup(page);
	await openList(page);
	await restoreButton(page, draft.text).click();
	await reply('unavailable');

	await expect(row(page, draft.text).getByRole('status')).toHaveCount(0);
	await expect(row(page, draft.text).getByRole('alert')).toHaveText(
		'下書きを復元できませんでした。Nagiのサーバーに接続できないため、時間をおいて、もう一度お試しください。',
	);
	await expectStatusLink(row(page, draft.text));
	await expect(page.getByRole('button', { name: '下書き一覧を閉じる' })).toBeEnabled();
	expect(deleted).toEqual([]);

	await restoreButton(page, draft.text).click();
	await expect(row(page, draft.text).getByRole('alert')).toHaveCount(0);
	await expectNoStatusLink(row(page, draft.text));
	await expect(row(page, draft.text).getByRole('status')).toBeVisible();
	await reply('ok');
	await expect(dialog(page)).toHaveCount(0);
	await expect(editor(page)).toHaveText(draft.text);
});

test('上書きを確認した復元も同じ行に表示し、失敗したら編集中の内容を残す', async ({ page }) => {
	const { reply } = await setup(page);
	await editor(page).click();
	await page.keyboard.type('編集中の文章');
	await openList(page);
	await restoreButton(page, draft.text).click();
	await page.locator('.draft-confirm').getByRole('button', { name: '復元' }).click();

	await expect(page.getByText('編集中の内容は破棄されます')).toHaveCount(0);
	await expect(row(page, draft.text).getByRole('status')).toHaveText('下書きを復元しています…');
	await expect(editor(page)).toHaveText('編集中の文章');
	await page.keyboard.press('Escape');
	await expect(page.locator('.post-modal')).toBeVisible();

	await reply('unavailable');
	await expect(row(page, draft.text).getByRole('alert')).toBeVisible();
	await expect(editor(page)).toHaveText('編集中の文章');

	await restoreButton(page, draft.text).click();
	await page.locator('.draft-confirm').getByRole('button', { name: '復元' }).click();
	await reply('ok');
	await expect(dialog(page)).toHaveCount(0);
	await expect(editor(page)).toHaveText(draft.text);
});

test('元の下書きを消せなかったときは、取得した内容を反映して一覧に残す', async ({ page }) => {
	const { reply } = await setup(page, { deleteFails: true });
	await openList(page);
	await restoreButton(page, draft.text).click();
	await reply('ok');

	await expect(dialog(page)).toHaveCount(0);
	await expect(editor(page)).toHaveText(draft.text);
	await expect(page.locator('.post-modal')).toContainText(
		'復元しましたが、元の下書きを削除できませんでした。一覧に残っています。',
	);
	await openList(page);
	await expect(row(page, draft.text)).toBeVisible();
});

// 復元中の表示の撮影用。`DRAFT_RESTORE_SCREENSHOTS=<保存先>` のときだけ動かす。
const shotDir = process.env.DRAFT_RESTORE_SCREENSHOTS;
for (const [label, viewport] of [
	['pc', { width: 1280, height: 800 }],
	['mobile', { width: 390, height: 844 }],
] as const) {
	for (const theme of ['light', 'dark'] as const) {
		test(`復元中の表示を撮影する（${label}・${theme}）`, async ({ page }) => {
			test.skip(!shotDir, '撮影するときだけ動かす');
			await page.setViewportSize(viewport);
			const { reply } = await setup(page, { theme });
			await openList(page);
			await restoreButton(page, draft.text).click();
			await expect(row(page, draft.text).getByRole('status')).toBeVisible();
			await page.screenshot({ path: `${shotDir}/draft-restoring-${label}-${theme}.png` });
			await reply('ok');
		});
	}
}
