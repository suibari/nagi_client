import { expect, test, type Page } from '@playwright/test';

// AUTH-21・UI-25: 権限の更新の開始に失敗したとき、無表示や生の英語にしない。
const UNAVAILABLE =
	'権限を更新できませんでした。サーバーに接続できないため、時間をおいて、もう一度お試しください。';

async function failingSignIn(page: Page) {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => {
		if (route.request().url().includes('EmojiGeneration'))
			return route.fulfill({ status: 401, json: { error: 'AuthRequired', message: 'x' } });
		return route.fulfill({ json: { items: [], cards: [], folders: [], uris: [], drafts: [] } });
	});
	// 認可の開始で、メタデータの取得がサーバーに届かなかった形で失敗させる。
	await page.route('**/src/lib/oauth/session.svelte.ts', (route) =>
		route.fulfill({
			contentType: 'application/javascript',
			body: `
				export * from '/src/lib/oauth/session.svelte.ts?reauth-original';
				export async function signIn() {
					throw new Error('Failed to resolve OAuth server metadata', {
						cause: new TypeError('Failed to fetch'),
					});
				}
			`,
		}),
	);
}

async function signInAs(page: Page) {
	// 起動直後に読み込むと、モジュールの差し替えと Vite の初回変換がぶつかることがある。
	await page.waitForLoadState('networkidle');
	await page.evaluate(async () => {
		// @ts-expect-error Vite resolves the browser module.
		const { session } = await import('/src/lib/oauth/session.svelte.ts');
		session.set({
			did: 'did:plc:reauth',
			getTokenInfo: async () => ({ scope: 'atproto' }),
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
		});
	});
}

test('エラーの欄がある操作は、ボタンの下に分類した文言を出す', async ({ page }) => {
	await failingSignIn(page);
	await page.goto('/emoji?tab=generate');
	await signInAs(page);
	const panel = page.locator('#emoji-panel-generate');
	const refresh = panel.getByRole('button', { name: 'ログイン権限を更新' });
	await refresh.click();
	await expect(panel.getByText(UNAVAILABLE)).toBeVisible();
	await expect(panel.getByRole('alert').filter({ hasText: UNAVAILABLE })).toHaveCount(1);
	await expect(page.getByText('Failed to fetch')).toHaveCount(0);
	await expect(refresh).toBeEnabled();
});

test('エラーの欄が無い操作は、画面下の通知に出す', async ({ page }) => {
	await failingSignIn(page);
	await page.goto('/settings');
	await signInAs(page);
	// セッションを差し替えると保存先の状態を読み直すので、落ち着いてから立てる。
	await page.waitForLoadState('networkidle');
	await page.evaluate(async () => {
		// @ts-expect-error Vite resolves the browser module.
		const { privateStorage } = await import('/src/lib/private-space/state.svelte.ts');
		privateStorage.needsReauth = true;
	});
	await page.getByRole('button', { name: '許可を更新' }).click();
	const notice = page.locator('.post-follow-notice');
	await expect(notice).toHaveAttribute('role', 'alert');
	await expect(notice).toContainText(UNAVAILABLE);
	await expect(page.getByRole('button', { name: '許可を更新' })).toBeEnabled();
});
