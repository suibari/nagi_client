import { expect, test, type Page, type Route } from '@playwright/test';

// UI-24・UI-25・POST-09・FEED-27: サーバー障害時の操作の失敗表示。
const did = 'did:plc:crosspost-viewer';
const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';
const UNAVAILABLE = 'サーバーに接続できないため、時間をおいて、もう一度お試しください。';

type Fail = (route: Route) => Promise<void>;
const status503: Fail = (route) =>
	route.fulfill({ status: 503, json: { error: 'Unavailable', message: 'PDS down' } });
const unreachable: Fail = (route) => route.abort('connectionrefused');
const status400: Fail = (route) =>
	route.fulfill({ status: 400, json: { error: 'InvalidRequest', message: 'Bad reply' } });

async function setup(page: Page, fail: { create?: Fail } = {}, locale: 'ja' | 'en' = 'ja') {
	await page.addInitScript((value) => {
		localStorage.setItem('nagi-locale', value);
	}, locale);
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [], records: [] } }),
	);
	await page.route('**/xrpc/com.atproto.repo.getRecord**', (route) =>
		route.fulfill({ json: { uri: `at://${did}/x/y`, cid, value: {} } }),
	);
	await page.route('**/xrpc/com.atproto.repo.createRecord', async (route) => {
		if (fail.create) return fail.create(route);
		const body = route.request().postDataJSON();
		await route.fulfill({ json: { uri: `at://${did}/${body.collection}/created`, cid } });
	});
	await page.route('**/xrpc/com.suibari.nagi.**', (route) => route.fulfill({ json: {} }));
	await page.goto('/dev/e2e/crosspost');
	await expect(page.getByTestId('local')).toBeVisible();
}

async function sendReply(
	page: Page,
	text: string,
	labels = { reply: '返信', send: /^(返信|投稿)/ },
) {
	await page.getByTestId('local').getByRole('button', { name: labels.reply, exact: true }).click();
	const composer = page.getByRole('dialog').last();
	await expect(composer).toBeVisible();
	await composer.getByRole('textbox').first().fill(text);
	await composer.getByRole('button', { name: labels.send }).last().click();
	return composer;
}

test.describe('投稿（POST-09）', () => {
	for (const [name, create] of [
		['503', status503],
		['応答なし', unreachable],
	] as const) {
		test(`${name}: サーバー障害の文言を出し、本文を残す`, async ({ page }) => {
			await setup(page, { create });
			const composer = await sendReply(page, 'メンテナンス中の投稿');
			const alert = composer.getByRole('alert');
			await expect(alert).toHaveText(`投稿を保存できませんでした。${UNAVAILABLE}`);
			await expect(alert).not.toContainText(/通信状態|PDS|503|Failed to fetch/);
			await expect(composer.getByRole('textbox').first()).toHaveText('メンテナンス中の投稿');
		});
	}

	test('400 は今の「受け付けてもらえませんでした」のまま', async ({ page }) => {
		await setup(page, { create: status400 });
		const composer = await sendReply(page, '返信先が消えた');
		await expect(composer.getByRole('alert')).toHaveText(
			'投稿を受け付けてもらえませんでした。投稿範囲や返信先を確認してください。',
		);
	});

	test('オフラインのときだけ、接続を確認するよう案内する', async ({ page, context }) => {
		// page.route は通信より先に応答するので、送信の失敗も合わせて再現する。
		await setup(page, { create: unreachable });
		await context.setOffline(true);
		const composer = await sendReply(page, 'オフラインの投稿');
		await expect(composer.getByRole('alert')).toHaveText(
			'投稿を保存できませんでした。インターネットに接続されていないようです。接続を確認して、もう一度お試しください。',
		);
		await expect(composer.getByRole('textbox').first()).toHaveText('オフラインの投稿');
	});

	test('英語表示でも分類した文言', async ({ page }) => {
		await setup(page, { create: status503 }, 'en');
		const composer = await sendReply(page, 'during maintenance', {
			reply: 'Reply',
			send: /^(Reply|Post)/,
		});
		await expect(composer.getByRole('alert')).toHaveText(
			'Could not save the post. The server could not be reached. Please wait a while and try again.',
		);
	});
});
