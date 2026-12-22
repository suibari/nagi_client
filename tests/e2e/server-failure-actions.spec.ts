import { expect, test, type Page, type Route } from '@playwright/test';
import { expectNoStatusLink, expectStatusLink } from './fixtures/service-status';

// UI-24・UI-25・POST-09・FEED-27: サーバー障害時の操作の失敗表示。
const did = 'did:plc:crosspost-viewer';
const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';
// 投稿・リアクション・編集・削除の送り先は利用者の PDS（ハーネスでは pds.example.com）。
const UNAVAILABLE =
	'ご利用のサーバー（pds.example.com）に接続できないため、時間をおいて、もう一度お試しください。';

type Fail = (route: Route) => Promise<void>;
const status503: Fail = (route) =>
	route.fulfill({ status: 503, json: { error: 'Unavailable', message: 'PDS down' } });
const unreachable: Fail = (route) => route.abort('connectionrefused');
const status400: Fail = (route) =>
	route.fulfill({ status: 400, json: { error: 'InvalidRequest', message: 'Bad reply' } });

type Fails = { create?: Fail; reaction?: Fail; put?: Fail; remove?: Fail; storage?: Fail };

async function setup(page: Page, fail: Fails = {}, locale: 'ja' | 'en' = 'ja') {
	await page.addInitScript((value) => {
		localStorage.setItem('nagi-locale', value);
	}, locale);
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [], records: [] } }),
	);
	await page.route('**/xrpc/com.atproto.repo.getRecord**', (route) => {
		const url = new URL(route.request().url());
		const collection = url.searchParams.get('collection');
		return route.fulfill({
			json: {
				uri: `at://${did}/${collection}/${url.searchParams.get('rkey')}`,
				cid,
				value: {
					$type: collection,
					text: 'Nagiだけのポスト',
					createdAt: '2026-11-05T00:00:00.000Z',
				},
			},
		});
	});
	await page.route('**/xrpc/com.atproto.repo.createRecord', async (route) => {
		const body = route.request().postDataJSON();
		const failure = body.collection === 'com.suibari.nagi.reaction' ? fail.reaction : fail.create;
		if (failure) return failure(route);
		await route.fulfill({ json: { uri: `at://${did}/${body.collection}/created`, cid } });
	});
	await page.route('**/xrpc/com.atproto.repo.putRecord', async (route) => {
		if (fail.put) return fail.put(route);
		const body = route.request().postDataJSON();
		await route.fulfill({ json: { uri: `at://${did}/${body.collection}/${body.rkey}`, cid } });
	});
	await page.route('**/xrpc/com.atproto.repo.deleteRecord', async (route) => {
		if (fail.remove) return fail.remove(route);
		await route.fulfill({ json: {} });
	});
	await page.route('**/xrpc/com.suibari.nagi.**', (route) => route.fulfill({ json: {} }));
	// リアクションの保存先は Nagi（公開 repo へ書く）とする（FEED-13）。
	await page.route('**/xrpc/com.suibari.nagi.getPrivateSpaceStatus**', (route) =>
		fail.storage
			? fail.storage(route)
			: route.fulfill({ json: { enabled: false, storage: 'appview' } }),
	);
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
			await expectNoStatusLink(composer);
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
		await expectNoStatusLink(composer);
		await expect(composer.getByRole('textbox').first()).toHaveText('オフラインの投稿');
	});

	test('英語表示でも分類した文言', async ({ page }) => {
		await setup(page, { create: status503 }, 'en');
		const composer = await sendReply(page, 'during maintenance', {
			reply: 'Reply',
			send: /^(Reply|Post)/,
		});
		await expect(composer.getByRole('alert')).toHaveText(
			'Could not save the post. Your server (pds.example.com) could not be reached. Please wait a while and try again.',
		);
	});
});

/** 先頭の絵文字でリアクションし、その絵文字を返す（並びは毎回変わる）。 */
async function react(page: Page, testId: string) {
	await page.getByTestId(testId).getByRole('button', { name: 'リアクションする' }).click();
	const item = page
		.getByRole('dialog', { name: 'クイックリアクション' })
		.locator('.reaction-quick-item')
		.first();
	const emoji = (await item.textContent())!.trim();
	await item.click();
	return emoji;
}

test.describe('リアクション（FEED-27）', () => {
	test('503で表示を戻し、画面下に赤系で1回だけ知らせる', async ({ page }) => {
		await setup(page, { reaction: status503 });
		const notice = page.locator('.post-follow-notice');
		const emoji = await react(page, 'local');
		await expect(notice).toHaveAttribute('role', 'alert');
		await expect(notice).toContainText(`リアクションできませんでした。${UNAVAILABLE}`);
		await expectNoStatusLink(notice);
		// 楽観表示は確定している状態（付いていない）へ戻る。
		await expect(
			page.getByTestId('local').getByRole('button', { name: new RegExp(emoji) }),
		).toHaveCount(0);
		const [color, danger] = await notice
			.locator('span')
			.first()
			.evaluate((node) => {
				const probe = document.createElement('span');
				probe.style.color = 'var(--danger)';
				document.body.append(probe);
				const expected = getComputedStyle(probe).color;
				probe.remove();
				return [getComputedStyle(node).color, expected];
			});
		expect(color).toBe(danger);

		// 閉じたあと、続けて別の投稿で失敗しても、60秒は出し直さない。
		await notice.getByRole('button', { name: '通知を閉じる' }).click();
		await expect(notice).toHaveCount(0);
		await react(page, 'other');
		await page.waitForTimeout(500);
		await expect(notice).toHaveCount(0);
	});

	test('保存先を確かめられないときは、Nagiのサーバーを名指す', async ({ page }) => {
		await setup(page, { storage: status503 });
		const notice = page.locator('.post-follow-notice');
		await react(page, 'local');
		await expect(notice).toContainText(
			'リアクションできませんでした。Nagiのサーバーに接続できないため、時間をおいて、もう一度お試しください。',
		);
		await expectStatusLink(notice);
		// 狭い幅でも、リンクと閉じるボタンが通知からはみ出さない。
		for (const width of [320, 375, 600]) {
			await page.setViewportSize({ width, height: 700 });
			expect(await notice.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
			await expect(notice.getByRole('link')).toBeInViewport({ ratio: 1 });
			await expect(notice.getByRole('button', { name: '通知を閉じる' })).toBeInViewport({
				ratio: 1,
			});
		}
	});
});

test.describe('投稿の編集・削除（FEED-27）', () => {
	test('編集の保存に失敗したら分類した文言を出し、本文を残す', async ({ page }) => {
		await setup(page, { put: unreachable });
		const bubble = page.getByTestId('local');
		await bubble.getByRole('button', { name: 'その他の投稿操作' }).click();
		await page.getByRole('menuitem', { name: '編集' }).click();
		const editor = bubble.locator('.inline-edit');
		await editor.locator('.cm-content').fill('直した本文');
		await editor.getByRole('button', { name: '投稿する' }).click();
		const alert = editor.getByRole('alert');
		await expect(alert).toHaveText(`投稿を編集できませんでした。${UNAVAILABLE}`);
		await expect(alert).not.toContainText(/Failed to fetch|fetch/i);
		await expect(editor.locator('.cm-content')).toHaveText('直した本文');
	});

	test('削除に失敗したら確認の中に分類した文言を出す', async ({ page }) => {
		await setup(page, { remove: status503 });
		await page.getByTestId('local').getByRole('button', { name: 'その他の投稿操作' }).click();
		await page.getByRole('menuitem', { name: '削除' }).click();
		const dialog = page.getByRole('dialog', { name: '投稿を削除しますか？' });
		await dialog.getByRole('button', { name: '削除する' }).click();
		await expect(dialog).toContainText(`投稿を削除できませんでした。${UNAVAILABLE}`);
		await expect(dialog).not.toContainText(/PDS down|503/);
	});
});
