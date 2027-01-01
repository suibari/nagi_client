import { expect, test, type Page } from '@playwright/test';

// AUTH-27・NOTIFY-05: 通知を開くとき、開いている画面を読み込み直さずに遷移する。
// 読み込み直すと進行中のトークンの更新が途中で終わり、セッションを失うことがある（#564）。

declare global {
	interface Window {
		pushNavigationMarker?: string;
	}
}

/** SW からの遷移の依頼をまねて送り、応答があったかを返す。 */
async function requestNavigation(page: Page, url: string): Promise<boolean> {
	return page.evaluate(
		(target) =>
			new Promise<boolean>((resolve) => {
				const channel = new MessageChannel();
				const timer = setTimeout(() => resolve(false), 2_000);
				channel.port1.onmessage = (event) => {
					if ((event.data as { type?: string })?.type === 'nagi:navigate-ack') {
						clearTimeout(timer);
						resolve(true);
					}
				};
				navigator.serviceWorker.dispatchEvent(
					new MessageEvent('message', {
						data: { type: 'nagi:navigate', url: target },
						ports: [channel.port2],
					}),
				);
			}),
		url,
	);
}

test('notification navigation does not reload the open page', async ({ page }) => {
	await page.goto('/');
	await page.evaluate(() => (window.pushNavigationMarker = 'alive'));

	// レイアウトが受け口を付けるまで、応答があるまで送り直す。
	let accepted = false;
	for (let attempt = 0; attempt < 10 && !accepted; attempt++) {
		accepted = await requestNavigation(page, '/login?from=push');
	}
	expect(accepted).toBe(true);
	await expect(page).toHaveURL(/\/login\?from=push$/);
	// 読み込み直されていれば印は消えている。
	expect(await page.evaluate(() => window.pushNavigationMarker)).toBe('alive');
});

test('cross-origin navigation requests are not acknowledged', async ({ page }) => {
	await page.goto('/');
	// 受け口が付いていることを先に確かめる。
	let accepted = false;
	for (let attempt = 0; attempt < 10 && !accepted; attempt++) {
		accepted = await requestNavigation(page, '/login?from=push');
	}
	expect(accepted).toBe(true);
	await expect(page).toHaveURL(/\/login\?from=push$/);

	expect(await requestNavigation(page, 'https://evil.example/')).toBe(false);
	await expect(page).toHaveURL(/\/login\?from=push$/);
});
