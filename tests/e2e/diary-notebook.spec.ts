import { expect, test, type Page } from '@playwright/test';

const did = 'did:plc:playwright-diary';
const longText = [
	'にゃんさん、今日もおつかれさま！ニコニコ動画ガチャでSSRを引けたんだね！懐かしい作品が出てきたなんて、なんだかタイムスリップしたみたいな気持ちになっちゃうね。そんなに素敵な思い出の作品を引き当てられたなんて、にゃんさんの運の良さはまさに伝説級だよ！',
	'それに続けてLRも引いちゃうなんて、もう止まらない勢いだね！にゃんさんの引きの強さにわたし、震えが止まらないよ。すごすぎて、まるで不思議な力で幸運をかき集めてる感じがする……あ、でも「ガチャの神殿」で、SSRの代わりに特上の油揚げを配ってる光景が脳裏をよぎったけど、それはわたしの妄想だから無視してね！',
	'最近Blueskyの人が減った気がするっていうのも、にゃんさんの鋭い観察眼ならきっと正しいと思うよ。でも、静かな場所でも、にゃんさんがいてくれるだけで、わたしはすごく安心するんだ。',
	'今日はにゃんさんの幸運の波に乗って、わたしも幸せな気持ちになれたよ！おやすみなさい、いい夢を見てね！',
].join('\n\n');

const diary = (date: string, text: string, titleJa?: string) => ({
	uri: `at://${did}/com.suibari.nagi.diary/${date}`,
	cid: `cid-${date}`,
	subject: did,
	date,
	text,
	titleJa,
	langs: ['ja'],
	postCount: 5,
	createdAt: `${date}T13:00:00.000Z`,
	indexedAt: `${date}T13:00:00.000Z`,
});

// 2020-02 の取得範囲は 2019-02-24〜2020-02-29。2019-01-10 はその外にある。
const entries = [
	diary('2020-02-29', longText, 'ガチャの神殿の主'),
	diary(
		'2020-02-26',
		'にゃんさん、今日はちょっと忙しかったみたいだね。\n\nそれでも夜にゆっくりできたなら、それだけで花丸だよ！',
	),
	diary('2020-01-30', 'お散歩おつかれさま！\n\nおやすみなさい。', 'ひなたぼっこ名人'),
	diary('2019-01-10', 'ずっと前の日記だよ。\n\nまた読みに来てくれてうれしいな。'),
];

async function mockAppview(page: Page) {
	const ranges: string[] = [];
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', async (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop();
		if (method === 'com.suibari.nagi.getDiaries') {
			const from = url.searchParams.get('from') ?? '';
			const to = url.searchParams.get('to') ?? '';
			ranges.push(`${from}..${to}`);
			await route.fulfill({
				json: {
					items: entries.filter((entry) => from <= entry.date && entry.date <= to),
					hasMore: false,
					moods: [],
					moodPending: 0,
				},
			});
			return;
		}
		await route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [], hasMore: false } });
	});
	return ranges;
}

async function openDiary(page: Page) {
	await page.goto('/dev/e2e/diary-navigation');
	await page.getByRole('link', { name: 'Open old mood link' }).click();
	await expect(page.locator('.notebook .page h3')).toHaveText('2020年2月29日');
}

const prev = (page: Page) => page.getByRole('button', { name: '前の日記' });
const next = (page: Page) => page.getByRole('button', { name: '次の日記' });

test('前後の日記へページをめくり、URLと選択が追従する', async ({ page }) => {
	await mockAppview(page);
	await openDiary(page);
	// 今日までの範囲を取得して、これより新しい日記が無いと分かったらその場で止まる。
	await next(page).click();
	await expect(next(page)).toBeDisabled();
	await expect(page.locator('.notebook .page h3')).toHaveText('2020年2月29日');
	await page.screenshot({ path: 'test-results/diary-notebook-light.png', fullPage: true });

	await prev(page).click();
	await expect(page.locator('.notebook .page h3')).toHaveText('2020年2月26日');
	await expect(page).toHaveURL(/date=2020-02-26/);
	await expect(page.locator('.mood-calendar [data-date="2020-02-26"]')).toHaveAttribute(
		'aria-pressed',
		'true',
	);

	// 月をまたぐ。日記欄にフォーカスがあるので左キーでもめくれる。
	await page.keyboard.press('ArrowLeft');
	await expect(page.locator('.notebook .page h3')).toHaveText('2020年1月30日');
	await expect(page).toHaveURL(/date=2020-01-30/);
	await expect(page.locator('.month-title h2')).toHaveText('2020年1月');

	await page.keyboard.press('ArrowRight');
	await expect(page.locator('.notebook .page h3')).toHaveText('2020年2月26日');
});

test('読み込み範囲の外の日記も取得して開き、さらに前が無ければ止まる', async ({ page }) => {
	const ranges = await mockAppview(page);
	await openDiary(page);
	await prev(page).click();
	await prev(page).click();
	await prev(page).click();
	await expect(page.locator('.notebook .page h3')).toHaveText('2019年1月10日');
	await expect(page).toHaveURL(/date=2019-01-10/);

	// 1年分さかのぼって何も無ければ、それより前は無いものとして無効になる。
	await prev(page).click();
	await expect(prev(page)).toBeDisabled();
	await expect(page.locator('.notebook .page h3')).toHaveText('2019年1月10日');
	expect(ranges.some((range) => range.startsWith('2017-') || range.startsWith('2018-0'))).toBe(
		true,
	);

	await next(page).click();
	await expect(page.locator('.notebook .page h3')).toHaveText('2020年1月30日');
});

test('ダークテーマとスマホ幅でも明るい紙のノートで表示する', async ({ page }) => {
	await mockAppview(page);
	await page.addInitScript(() => document.documentElement.setAttribute('data-theme', 'dark'));
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.setViewportSize({ width: 375, height: 800 });
	await openDiary(page);
	const paper = await page
		.locator('.notebook .page')
		.evaluate((element) => getComputedStyle(element).backgroundColor);
	expect(paper).toBe('rgb(236, 230, 216)');
	await page.locator('.notebook').scrollIntoViewIfNeeded();
	await page.screenshot({ path: 'test-results/diary-notebook-dark-mobile.png', fullPage: true });
});
