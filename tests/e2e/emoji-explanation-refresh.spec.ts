import { expect, test, type Page } from '@playwright/test';

// #480: 解説が直ったあと、えもじずかんでは新しい解説が出るのに、本文のホバーは古い解説のままだった。
const NEKO = 'at://did:plc:emoji-maker/blue.moji.collection.item/neko';
const OLD = { ja: 'ねこの古い解説だよ。', en: 'The old explanation of neko.' };
const REVISED = { ja: 'ねこの直した解説だよ。', en: 'The revised explanation of neko.' };
const LONG = { ja: 'ねこの長い解説だよ。', en: 'The long explanation of neko.' };
const PAGE = '/dev/e2e/emoji-explanations';

/** 照会（getEmojiExplanations）は古い版を返し続け、詳細（getEmojiCard）は直した版を返す。 */
async function mock(page: Page, locale: 'ja' | 'en') {
	const explanationRequests: string[][] = [];
	await page.addInitScript((locale) => localStorage.setItem('nagi-locale', locale), locale);
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#e88"/></svg>',
		}),
	);
	await page.route('**/xrpc/**', async (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop() ?? '';
		if (method === 'com.suibari.nagi.getEmojiExplanations') {
			const uris = url.searchParams.getAll('uris');
			explanationRequests.push(uris);
			return route.fulfill({
				json: {
					explanations: uris
						.filter((uri) => uri === NEKO)
						.map((uri) => ({ uri, short: OLD, long: LONG })),
				},
			});
		}
		if (method === 'com.suibari.nagi.getEmojiCard') {
			const uri = url.searchParams.get('uri') ?? '';
			const name = uri.split('/').pop() ?? '';
			return route.fulfill({
				json: {
					emoji: {
						uri,
						cid: `bafy-${name}`,
						did: 'did:plc:emoji-maker',
						name: `:${name}:`,
						url: `/api/emoji-asset/did:plc:emoji-maker/${name}/bafy-${name}`,
						mediaType: 'image/png',
					},
					author: { did: 'did:plc:emoji-maker', handle: 'maker.nagi.example' },
					...(uri === NEKO ? { explanation: { short: REVISED, long: LONG } } : {}),
					similar: [],
				},
			});
		}
		if (method === 'com.suibari.nagi.getEmojiComments')
			return route.fulfill({ json: { items: [] } });
		return route.fulfill({ json: {} });
	});
	return { explanationRequests };
}

const bodyEmoji = (page: Page) =>
	page
		.getByTestId('post')
		.locator('.inline-bluemoji-trigger')
		.filter({ has: page.locator('img[alt="neko"]') });

for (const locale of ['ja', 'en'] as const) {
	test(`えもじずかんの詳細で直った解説を受け取ったら、ホバーも直した解説を出す（#480・${locale}）`, async ({
		page,
	}) => {
		const { explanationRequests } = await mock(page, locale);
		await page.goto(PAGE);
		const tooltip = page.getByRole('tooltip');

		await bodyEmoji(page).hover();
		await expect(tooltip).toContainText(OLD[locale]);

		// 吹き出しの入口から、えもじずかんの詳細を開く。詳細は直した版を返す。
		const details = page.getByRole('button', {
			name: locale === 'ja' ? ':neko: をくわしく見る' : 'See details of :neko:',
		});
		await details.hover();
		await details.click();
		const dialog = page.locator('dialog.emoji-card-dialog');
		await expect(dialog).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);

		// 詳細を閉じるとフォーカスが絵文字へ戻り、吹き出しが出ることがあるので、いったん閉じる。
		await page.mouse.move(0, 0);
		await page.keyboard.press('Escape');
		await page.locator('body').click({ position: { x: 1, y: 1 } });
		await expect(tooltip).toHaveCount(0);
		await bodyEmoji(page).hover();
		await expect(tooltip).toContainText(REVISED[locale]);
		await expect(tooltip).not.toContainText(OLD[locale]);
		// 揃えるために照会を引き直してはいない（EMOJI-09 の「一度引いた解説は問い合わせ直さない」）。
		expect(explanationRequests.flat().filter((uri) => uri === NEKO)).toHaveLength(1);
	});
}
