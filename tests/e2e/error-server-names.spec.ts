import { expect, test, type Page } from '@playwright/test';
import { expectNoStatusLink, expectStatusLink } from './fixtures/service-status';

// UI-24・AUTH-20: 認可の開始に失敗したとき、接続できないサーバーを名指しする。
// OAuthのライブラリは差し替えず、実際のエラーの形で確かめる。
const DID = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';

async function open(page: Page, locale: 'ja' | 'en' = 'ja') {
	await page.addInitScript((value) => localStorage.setItem('nagi-locale', value), locale);
	await page.route('**/xrpc/**', (route) => route.fulfill({ json: {} }));
	// Nagiの登録先は一般登録を受け付けている（AUTH-07）。
	await page.route('https://pds.nagi.nexus/xrpc/com.atproto.server.describeServer', (route) =>
		route.fulfill({ json: { inviteCodeRequired: false, availableUserDomains: ['.nagi.nexus'] } }),
	);
	await page.goto('/login');
	const card = page.locator('.login-card');
	await expect(card.getByRole('textbox')).toBeVisible({ timeout: 20_000 });
	return card;
}

async function login(page: Page, handle: string) {
	const card = page.locator('.login-card');
	const input = card.getByRole('textbox');
	await input.fill(handle);
	// 候補の一覧がボタンに重なるので、入力欄の Enter で送る（ボタンと同じ処理）。
	await input.press('Enter');
	return card.getByRole('alert');
}

test('ハンドルの解決先に届かなければ、Blueskyのサーバーを名指しする', async ({ page }) => {
	await open(page);
	await page.route('https://bsky.social/**', (route) => route.abort('connectionrefused'));
	const alert = await login(page, 'alice.nagi.nexus');
	await expect(alert).toHaveText(
		'ログインを始められませんでした。Blueskyのサーバー（bsky.social）に接続できないため、時間をおいて、もう一度お試しください。',
		{ timeout: 25_000 },
	);
	await expectNoStatusLink(page.locator('.login-card'));
});

test('利用者のサーバーに届かなければ、ホスト名で名指しする', async ({ page }) => {
	await open(page);
	await page.route('https://bsky.social/xrpc/com.atproto.identity.resolveHandle**', (route) =>
		route.fulfill({ json: { did: DID } }),
	);
	await page.route('https://plc.directory/**', (route) =>
		route.fulfill({
			contentType: 'application/did+ld+json',
			json: {
				'@context': ['https://www.w3.org/ns/did/v1'],
				id: DID,
				alsoKnownAs: ['at://alice.example.com'],
				verificationMethod: [],
				service: [
					{
						id: '#atproto_pds',
						type: 'AtprotoPersonalDataServer',
						serviceEndpoint: 'https://pds.example.com',
					},
				],
			},
		}),
	);
	await page.route('https://pds.example.com/**', (route) =>
		route.fulfill({ status: 503, body: 'Service Unavailable' }),
	);
	const alert = await login(page, 'alice.example.com');
	await expect(alert).toHaveText(
		'ログインを始められませんでした。ご利用のサーバー（pds.example.com）に接続できないため、時間をおいて、もう一度お試しください。',
		{ timeout: 25_000 },
	);
	await expectNoStatusLink(page.locator('.login-card'));
});

test('Nagiの登録先に届かなければ、Nagiのサーバーを名指しする', async ({ page }) => {
	const card = await open(page);
	await page.route('https://pds.nagi.nexus/.well-known/**', (route) =>
		route.abort('connectionrefused'),
	);
	await card.getByRole('button', { name: 'アカウント作成', exact: true }).click();
	await card.getByRole('button', { name: /^Nagi/ }).first().click();
	await expect(card.locator('.signup-path').getByRole('alert')).toHaveText(
		'登録を始められませんでした。Nagiのサーバーに接続できないため、時間をおいて、もう一度お試しください。',
		{ timeout: 25_000 },
	);
	await expectStatusLink(card.locator('.signup-path'));
});

test('英語でも同じく名指しする', async ({ page }) => {
	await open(page, 'en');
	await page.route('https://bsky.social/**', (route) => route.abort('connectionrefused'));
	const alert = await login(page, 'alice.nagi.nexus');
	await expect(alert).toHaveText(
		'Could not start login. The Bluesky server (bsky.social) could not be reached. Please wait a while and try again.',
		{ timeout: 25_000 },
	);
	await expectNoStatusLink(page.locator('.login-card'));
});
