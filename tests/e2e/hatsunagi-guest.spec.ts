import { expect, test, type Page } from '@playwright/test';

// SEASON-29: ゲストのおみくじ。紙は端末にだけ置き、認証の要る API は1つも呼ばない。
const paper = {
	year: 2027,
	title: '合成大吉',
	items: [
		{ key: 'wish', labelJa: '願望', labelEn: 'Wishes' },
		{ key: 'love', labelJa: '恋愛', labelEn: 'Love' },
		{ key: 'study', labelJa: '学問', labelEn: 'Study' },
	],
	commentStatus: 'writing',
};
const readyPaper = {
	...paper,
	items: paper.items.map((item) => ({ ...item, commentJa: '合成の一言', commentEn: 'Synthetic' })),
	commentJa: '合成の締め',
	commentEn: 'Synthetic closing',
	commentStatus: 'ready',
};
type Reply = { status?: number; json: object };

async function open(page: Page, replies: Reply[], { drawOpen = true, locale = 'ja' } = {}) {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript((value) => localStorage.setItem('nagi-locale', value), locale);
	await page.clock.setFixedTime(new Date('2027-01-02T10:00:00+09:00'));
	const tokens: string[] = [];
	const methods: string[] = [];
	await page.route('**/xrpc/**', (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop() ?? '';
		methods.push(method);
		if (method === 'com.suibari.nagi.getOmikujiBoard')
			return route.fulfill({
				json: { year: 2027, rows: 3, knotsPerRow: 8, drawOpen, knots: [], reservedSlots: [] },
			});
		if (method === 'com.suibari.nagi.drawGuestOmikuji') {
			expect(route.request().headers().authorization).toBeUndefined();
			tokens.push(route.request().postDataJSON().deviceToken);
			return route.fulfill(replies[Math.min(tokens.length, replies.length) - 1]);
		}
		return route.fulfill({ json: { items: [], hasMore: false, feed: [] } });
	});
	await page.goto('/hatsunagi');
	return { tokens, methods };
}
const draw = (page: Page) => page.getByRole('button', { name: 'おみくじを引く' });

test('ログインせずに引いて、解説を受け取り、開き直しても同じ紙が出る', async ({ page }) => {
	const { tokens, methods } = await open(page, [
		{ json: { paper } },
		{ json: { paper: readyPaper } },
	]);
	await draw(page).click();
	await expect(page.getByRole('article', { name: '合成大吉' })).toBeVisible();
	await expect(page.getByText('botたんが解説を書いています…')).toBeVisible();
	await expect(page.getByRole('button', { name: '画像を保存' })).toBeDisabled();
	await expect(page.getByText('合成の締め')).toBeVisible({ timeout: 10_000 });
	expect(tokens).toHaveLength(2);
	expect(tokens[0]).toBe(tokens[1]);
	expect(tokens[0]).toMatch(/^[0-9a-f]{64}$/);

	// 結ぶ操作は出さず、ログインとアカウント作成の入口を出す。
	await expect(page.getByRole('button', { name: 'ここに結ぶ' })).toHaveCount(0);
	await expect(page.locator('.rope-board .slot.empty')).toHaveCount(0);
	await expect(page.getByText(/結ぶにはログインが必要です/)).toBeVisible();

	await page.reload();
	await expect(page.getByText('合成の締め')).toBeVisible();
	await expect(draw(page)).toHaveCount(0);
	expect(tokens).toHaveLength(2);
	expect(methods.filter((name) => /\.(drawOmikuji|tieOmikuji|putRecord)$/.test(name))).toEqual([]);

	await page.locator('.join').getByRole('link').click();
	await expect(page).toHaveURL(/\/login$/);
	expect(await page.evaluate(() => localStorage.getItem('nagi.oauth.return-to'))).toBe(
		'/hatsunagi',
	);
});

test('シェアは4つの操作と画像の保存で、リンクは初凪のページにする', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await open(page, [{ json: { paper: readyPaper } }]);
	await draw(page).click();
	const share = page.locator('.share').getByRole('button');
	await expect(share).toHaveText([
		'Nagiでシェア',
		'Blueskyでシェア',
		'Xでシェア',
		'リンクをコピー',
		'画像を保存',
	]);
	await page.getByRole('button', { name: 'リンクをコピー' }).click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
		`${new URL(page.url()).origin}/hatsunagi`,
	);
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: '画像を保存' }).click();
	expect((await download).suggestedFilename()).toBe('nagi-hatsunagi-2027.png');
	await page.getByRole('button', { name: 'Nagiでシェア' }).click();
	await expect(page).toHaveURL(/\/login$/);
});

test('書けなかったときは題と項目だけを出し、すぐには頼み直せない', async ({ page }) => {
	await open(page, [{ json: { paper: { ...paper, commentStatus: 'failed' } } }]);
	await draw(page).click();
	await expect(page.getByText(/botたんの解説を書けませんでした/)).toBeVisible();
	const retry = page.getByRole('button', { name: '解説をもう一度お願いする' });
	await expect(retry).toBeDisabled();
	await page.clock.setFixedTime(new Date('2027-01-02T10:11:00+09:00'));
	await page.reload();
	await expect(retry).toBeEnabled();
});

test('期間外・引きすぎ・失敗を敬語で伝える', async ({ page }) => {
	await open(page, [
		{ status: 500, json: {} },
		{ status: 429, json: { error: 'RateLimitExceeded', retryAfterSeconds: 290 } },
		{ status: 403, json: { error: 'Closed' } },
	]);
	await draw(page).click();
	await expect(page.getByRole('alert')).toHaveText(
		'おみくじを引けませんでした。時間をおいて、もう一度お試しください。',
	);
	await draw(page).click();
	await expect(page.getByRole('alert')).toContainText('5分ほどおいてから');
	await draw(page).click();
	await expect(page.getByText(/おみくじを引けるのは1月1日〜7日です/)).toBeVisible();
	await expect(draw(page)).toHaveCount(0);
});

test('英語表示では文もリンクも英語にする', async ({ page }) => {
	await open(page, [{ json: { paper: readyPaper } }], { locale: 'en' });
	await page.getByRole('button', { name: 'Draw a fortune' }).click();
	await expect(page.getByText('Synthetic closing')).toBeVisible();
	await expect(page.getByText(/Tying needs an account/)).toBeVisible();
	const popup = page.waitForEvent('popup');
	await page.getByRole('button', { name: /Bluesky/ }).click();
	const text = new URL((await popup).url()).searchParams.get('text');
	expect(text).toContain('My Hatsunagi fortune: “合成大吉”');
	expect(text).toMatch(/\/hatsunagi\?lang=en$/);
});

for (const width of [320, 390, 1280]) {
	test(`シェアの操作と案内は、紙と両端がそろう（幅${width}）`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await open(page, [{ json: { paper: readyPaper } }]);
		await draw(page).click();
		await expect(page.locator('.join')).toBeVisible();
		const box = async (name: string) => {
			const { x, y, width } = (await page.getByRole('button', { name }).boundingBox())!;
			return { left: Math.round(x), right: Math.round(x + width), top: Math.round(y) };
		};
		const paperBox = (await page.getByRole('article', { name: '合成大吉' }).boundingBox())!;
		const left = Math.round(paperBox.x);
		const right = Math.round(paperBox.x + paperBox.width);
		for (const name of ['Nagiでシェア', 'Blueskyでシェア', 'Xでシェア'])
			expect(await box(name)).toMatchObject({ left, right });
		const copy = await box('リンクをコピー');
		const save = await box('画像を保存');
		expect(copy.top).toBe(save.top);
		expect(copy.left).toBe(left);
		expect(save.right).toBe(right);
		const join = (await page.locator('.join').boundingBox())!;
		expect([Math.round(join.x), Math.round(join.x + join.width)]).toEqual([left, right]);
	});
}
