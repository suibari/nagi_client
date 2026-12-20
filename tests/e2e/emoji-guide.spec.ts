import { expect, test, type Page } from '@playwright/test';

const emoji = (name: string) => ({
	uri: `at://did:plc:emoji-maker/blue.moji.collection.item/${name}`,
	cid: `bafy-${name}`,
	did: 'did:plc:emoji-maker',
	name: `:${name}:`,
	url: `/api/emoji-asset/did:plc:emoji-maker/${name}/bafy-${name}`,
	mediaType: 'image/png',
});
const explained = (name: string) => ({
	emoji: emoji(name),
	explanation: {
		short: { ja: `${name}の短い解説`, en: `"${name}" in short.` },
		long: { ja: `${name}の解説だよ`, en: `"${name}" explained in English.` },
	},
});

/** 45個（解説あり40・なし5）。ミュートした絵文字を1つ含む。 */
const GUIDE = [
	...Array.from({ length: 40 }, (_, i) => explained(`guide${i}`)),
	...Array.from({ length: 5 }, (_, i) => ({ emoji: emoji(`plain${i}`) })),
];

async function mock(page: Page, { locale = 'ja', fail = false } = {}) {
	const guideRequests: string[] = [];
	await page.addInitScript((value) => localStorage.setItem('nagi-locale', value), locale);
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#8ce"/></svg>',
		}),
	);
	await page.route('**/xrpc/**', (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop() ?? '';
		if (method === 'com.suibari.nagi.getEmojiGuide') {
			guideRequests.push(url.search);
			if (fail) return route.fulfill({ status: 500, json: { error: 'InternalServerError' } });
			return route.fulfill({ json: { emojis: GUIDE } });
		}
		if (method === 'com.suibari.nagi.getMutes')
			return route.fulfill({
				json: {
					actors: [],
					tags: [],
					contents: [
						{
							subjectType: 'emoji',
							subject: emoji('guide1').uri,
							createdAt: '2026-12-20T00:00:00Z',
						},
					],
				},
			});
		return route.fulfill({ json: { generations: [], items: [], records: [] } });
	});
	return { guideRequests };
}

const guideItems = (page: Page) => page.locator('#emoji-panel-guide .emoji-guide-item');

test('未ログインでもずかんを見られ、30個を解説付きで、順位や回数なしで並べる（EMOJI-11）', async ({
	page,
}) => {
	const { guideRequests } = await mock(page);
	await page.goto('/emoji?tab=guide');
	await expect(page.getByRole('tab', { name: 'えもじずかん' })).toHaveAttribute(
		'aria-selected',
		'true',
	);
	await expect(guideItems(page)).toHaveCount(30);
	await expect(guideItems(page).first()).toContainText(':guide0:');
	await expect(guideItems(page).first()).toContainText('guide0の解説だよ');
	// ずかんには長い版を出し、ホバー用の短い版は出さない（API-35）。
	await expect(guideItems(page).first()).not.toContainText('guide0の短い解説');
	// 順位・回数・人気を出さない。
	await expect(page.locator('#emoji-panel-guide')).not.toContainText(
		/位|回|人気|ランキング|\d+\s*(uses|times)/,
	);
	expect(guideRequests[0]).toContain('limit=45');
	// ほかのタブはログインを促す。
	await page.getByRole('tab', { name: 'えもじをつくる' }).click();
	await expect(page.getByRole('tabpanel')).toContainText('ログイン');
});

test('未ログインでお気に入りを押すとログインへ進み、戻り先をずかんにする', async ({ page }) => {
	await mock(page);
	await page.goto('/emoji?tab=guide');
	await guideItems(page)
		.first()
		.getByRole('button', { name: /お気に入りに追加/ })
		.click();
	await expect(page).toHaveURL(/\/login/);
	expect(await page.evaluate(() => Object.values(localStorage).includes('/emoji?tab=guide'))).toBe(
		true,
	);
});

test('ログイン中はお気に入りに追加・解除でき、ミュートした絵文字は出さない', async ({ page }) => {
	await mock(page);
	await page.goto('/emoji');
	// 起動時のセッション復元が終わってから差し込む（途中で入れると復元で消える）。
	await expect(page.locator('.emoji-custom-section .signed-out-notice')).toBeVisible();
	await page.evaluate(async () => {
		// @ts-expect-error Vite resolves the browser module.
		const { session } = await import('/src/lib/oauth/session.svelte.ts');
		session.set({
			did: 'did:plc:emoji-guide',
			getTokenInfo: async () => ({ scope: 'atproto' }),
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
		});
	});
	// 未ログインでもタブは出る（ずかんのため）ので、ログイン後の中身が描かれるのを待つ。
	await expect(page.locator('.emoji-settings-tabs')).toBeVisible();
	await expect(page.locator('.emoji-custom-section .signed-out-notice')).toHaveCount(0);
	await page.getByRole('tab', { name: 'えもじずかん' }).click();
	await expect(guideItems(page)).toHaveCount(30);
	await expect(page.locator('#emoji-panel-guide')).not.toContainText(':guide1:');
	const first = guideItems(page).first();
	await first.getByRole('button', { name: /お気に入りに追加/ }).click();
	await expect(first.getByRole('button', { name: /お気に入りから外す/ })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	// 上のお気に入りの編集にも並ぶ。
	await expect(page.locator('.emoji-favorites-section img[alt="guide0"]')).toBeVisible();
	await first.getByRole('button', { name: /お気に入りから外す/ }).click();
	await expect(first.getByRole('button', { name: /お気に入りに追加/ })).toBeVisible();
});

test('「ほかの絵文字を見る」で引き直す', async ({ page }) => {
	const { guideRequests } = await mock(page);
	await page.goto('/emoji?tab=guide');
	await expect(guideItems(page)).toHaveCount(30);
	await page.getByRole('button', { name: 'ほかの絵文字を見る' }).click();
	await expect.poll(() => guideRequests.length).toBe(2);
	expect(guideRequests[1]).toMatch(/draw=\d+/);
});

test('取得に失敗したら、そのことと試し直す操作を示す', async ({ page }) => {
	await mock(page, { fail: true });
	await page.goto('/emoji?tab=guide');
	const alert = page.locator('#emoji-panel-guide [role="alert"]');
	await expect(alert).toContainText('えもじずかんを読み込めませんでした');
	await expect(alert.getByRole('button', { name: 'もう一度' })).toBeVisible();
});

test('英語表示では英語の解説を出す', async ({ page }) => {
	await mock(page, { locale: 'en' });
	await page.goto('/emoji?tab=guide');
	await expect(page.getByRole('tab', { name: 'Emoji guide' })).toBeVisible();
	await expect(guideItems(page).first()).toContainText('"guide0" explained in English.');
});
