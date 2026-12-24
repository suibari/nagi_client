import { expect, test, type Page } from '@playwright/test';

// FEED-33〜FEED-36・UI-30・PROFILE-26・NOTIFY-19: おるすばんbotたん。人物と本文はすべて合成。
const bot = {
	did: 'did:plc:bot',
	handle: 'bot-tan.example',
	displayName: '全肯定botたん',
	isBot: true,
};
const people = [
	{ did: 'did:plc:a', handle: 'a.example', displayName: 'あおい' },
	{ did: 'did:plc:b', handle: 'b.example', displayName: 'みどり' },
	{ did: 'did:plc:c', handle: 'c.example', displayName: 'ももか' },
	{ did: 'did:plc:d', handle: 'd.example', displayName: 'そら' },
	{ did: 'did:plc:e', handle: 'e.example', displayName: 'くろ' },
];
const post = (
	author: (typeof people)[number],
	id: string,
	text: string,
	at = '2026-12-24T03:00:00.000Z',
) => ({
	uri: `at://${author.did}/com.suibari.nagi.post/${id}`,
	cid: `c-${id}`,
	author,
	text,
	createdAt: at,
	indexedAt: at,
	reactions: [],
	isBot: false,
	isAffirmation: false,
});
const items = [
	{
		section: 'diary',
		post: post(people[0], 'p1', 'このまえ教えてもらった店、行ってきたよ！ほんとにおいしかった'),
		summary: 'さっき、あおいさんが教えてもらった店に行って、ほんとにおいしかったって書いてたよ！',
	},
	{
		section: 'creative',
		post: post(people[1], 'p2', '冬の空をテーマに一枚描きました。色を重ねるのが楽しかった'),
	},
	{
		section: 'main',
		post: post(people[2], 'p3', '週末のイベントの話。来週も集まれそうな人いるかな？'),
		postCount: 4,
		authorCount: 3,
	},
	{
		section: 'main',
		post: post(people[3], 'p4', 'ひさしぶりに早起きして散歩した。空気が冷たくて気持ちいい'),
	},
	{
		section: 'main',
		heavy: true,
		author: people[4],
		summary: 'さっき、くろさん、しんどいことがあったみたい。',
	},
].map((item) => ({
	uri: item.post?.uri ?? `at://${people[4].did}/com.suibari.nagi.post/p5`,
	postCount: 1,
	authorCount: 1,
	heavy: false,
	rare: false,
	...item,
}));
const digest = {
	digestId: 'digest-1',
	coveredFrom: '2026-12-23T22:00:00.000Z',
	coveredUntil: '2026-12-24T03:00:00.000Z',
	items,
};

const ALL_ON = {
	activityAnalysis: true,
	drawingGift: true,
	postAssist: true,
	autoReaction: true,
	radio: true,
	spacesBadge: true,
	videoSelection: true,
	businessCard: true,
};
type Options = {
	radioAt?: string;
	homeDigest?: boolean;
	replaceOnAck?: boolean;
	locale?: 'ja' | 'en';
};

async function mock(page: Page, options: Options = {}) {
	const acks: unknown[] = [];
	let current: typeof digest | undefined = digest;
	let notificationPreferences = {};
	await page.addInitScript(
		(locale) => localStorage.setItem('nagi-locale', locale),
		options.locale ?? 'ja',
	);
	await page.route('**/xrpc/**', (route) => {
		const request = route.request();
		switch (new URL(request.url()).pathname.split('/').pop()) {
			case 'com.suibari.nagi.getPreferences':
				return route.fulfill({
					json: {
						readPositions: [],
						emojiFavorites: [],
						feedTabs: [],
						notificationPreferences,
						featureSwitches: { ...ALL_ON, homeDigest: options.homeDigest ?? true },
					},
				});
			case 'com.suibari.nagi.putPreferences': {
				const body = request.postDataJSON();
				notificationPreferences = body.notificationPreferences ?? notificationPreferences;
				return route.fulfill({
					json: {
						readPositions: [],
						emojiFavorites: [],
						feedTabs: [],
						notificationPreferences,
						featureSwitches: { ...ALL_ON, homeDigest: true, ...body.featureSwitches },
					},
				});
			}
			case 'com.suibari.nagi.getHomeDigest':
				return route.fulfill({ json: current ? { digest: current } : {} });
			case 'com.suibari.nagi.ackHomeDigest':
				acks.push(request.postDataJSON());
				if (options.replaceOnAck && acks.length === 1) {
					current = { ...digest, digestId: 'digest-2', items: digest.items.slice(1) };
					return route.fulfill({ status: 409, json: { error: 'home_digest_updated' } });
				}
				current = undefined;
				return route.fulfill({ json: {} });
			case 'com.suibari.nagi.getRadioTrack':
				return route.fulfill({
					json: {
						hasUnread: false,
						track: {
							slotKey: 'r1',
							title: '冬の歌',
							artist: 'テストアーティスト',
							comment: 'きょうはこの一曲を。',
							commentJa: 'きょうはこの一曲を。',
							commentEn: 'A song for today.',
							publishedAt: options.radioAt ?? '2026-12-23T12:00:00.000Z',
						},
					},
				});
			case 'com.suibari.nagi.getHomeTimeline':
				return route.fulfill({
					json: {
						botActor: bot,
						items: [
							post(people[3], 't1', 'ひさしぶりに早起きして散歩した。空気が冷たくて気持ちいい'),
							post(people[2], 't2', '週末のイベントの話。来週も集まれそうな人いるかな？'),
							post(people[1], 't3', '冬の空をテーマに一枚描きました。色を重ねるのが楽しかった'),
						],
						hasMore: false,
					},
				});
		}
		return route.fulfill({
			json: { items: [], folders: [], uris: [], drafts: [], hasMore: false, actors: [], tags: [] },
		});
	});
	await page.goto('/dev/e2e/home-digest');
	await expect(page.getByRole('link', { name: 'Open Home' })).toBeVisible({ timeout: 20_000 });
	return { acks };
}

async function openHome(page: Page) {
	await page.getByRole('link', { name: 'Open Home' }).click();
	await expect(
		page.locator('section.timeline').getByText('ひさしぶりに早起きして散歩した'),
	).toBeVisible();
}
const card = (page: Page, variant: 'sidebar' | 'feed') =>
	page.getByTestId(`home-digest-${variant}`);
const shot = (page: Page, name: string, fullPage = false) =>
	page.screenshot({ path: `test-results/home-digest/${name}.png`, fullPage });

test.describe('pc', () => {
	test.use({ viewport: { width: 1280, height: 900 } });

	test('右ペインに出し、ホームに点を付け、「わかった」で閉じる', async ({ page }) => {
		const { acks } = await mock(page);
		await openHome(page);
		const sidebar = card(page, 'sidebar');
		await expect(sidebar.getByText('おるすばんbotたん')).toBeVisible();
		await expect(sidebar.getByRole('listitem')).toHaveCount(5);
		await expect(sidebar.getByText('3行日記')).toBeVisible();
		await expect(sidebar.getByText('作品')).toBeVisible();
		await expect(sidebar.getByText('ほか 3 件')).toBeVisible();
		await expect(sidebar.getByRole('link', { name: /このまえ教えてもらった店/ })).toHaveAttribute(
			'href',
			'/thread/did:plc:a/p1',
		);
		// 重い話は本文を出さず、作者への入口だけ。
		await expect(sidebar.getByRole('link', { name: /くろ/ })).toHaveAttribute(
			'href',
			'/profile/did:plc:e',
		);
		// botたんの1文は作者の下に出し、本文の書き出しはその下に残す。重い話は一般的な言葉だけ。
		const first = sidebar.getByRole('listitem').first();
		await expect(first.locator('.home-digest-summary')).toHaveText(
			'さっき、あおいさんが教えてもらった店に行って、ほんとにおいしかったって書いてたよ！',
		);
		await expect(first.locator('.home-digest-excerpt')).toContainText('このまえ教えてもらった店');
		await expect(sidebar.getByText('さっき、くろさん、しんどいことがあったみたい。')).toBeVisible();
		// 1文の無い件は今の形のまま。
		await expect(sidebar.getByRole('listitem').nth(1).locator('.home-digest-summary')).toHaveCount(
			0,
		);
		// 広い幅では、ホームの上には出さない。
		await expect(card(page, 'feed')).toBeHidden();
		await expect(
			page.locator('.side-nav .nav-unread-dot', { hasText: 'おるすばんbotたんのまとめがあります' }),
		).toHaveCount(1);
		await shot(page, 'pc-home');

		await sidebar.getByRole('button', { name: 'わかった' }).click();
		await expect
			.poll(() => acks)
			.toEqual([{ digestId: 'digest-1', coveredUntil: digest.coveredUntil }]);
		await expect(sidebar).toHaveCount(0);
		await expect(page.getByText('おるすばんbotたんのまとめがあります')).toHaveCount(0);
		// まとめが消えたら、右ペインはラジオに戻る。
		await expect(page.getByText('冬の歌')).toBeVisible();
		await shot(page, 'pc-after-ack');
	});

	test('ラジオの方が新しければ、右ペインはラジオのまま（点は残る）', async ({ page }) => {
		await mock(page, { radioAt: '2026-12-24T04:00:00.000Z' });
		await openHome(page);
		await expect(page.getByText('冬の歌')).toBeVisible();
		await expect(card(page, 'sidebar')).toHaveCount(0);
		await expect(
			page.locator('.side-nav .nav-unread-dot', { hasText: 'おるすばんbotたんのまとめがあります' }),
		).toHaveCount(1);
	});

	test('作り直されていたら、新しいまとめに入れ替えて知らせる', async ({ page }) => {
		const { acks } = await mock(page, { replaceOnAck: true });
		await openHome(page);
		const sidebar = card(page, 'sidebar');
		await sidebar.getByRole('button', { name: 'わかった' }).click();
		await expect(sidebar.getByText('新しい投稿が届いたので、まとめを作り直したよ。')).toBeVisible();
		await expect(sidebar.getByRole('listitem')).toHaveCount(4);
		expect(acks).toHaveLength(1);
		await shot(page, 'pc-replaced');
	});

	test('英語の表示では1文を出さず、本文の書き出しだけにする', async ({ page }) => {
		await mock(page, { locale: 'en' });
		await openHome(page);
		const sidebar = card(page, 'sidebar');
		await expect(sidebar.getByRole('listitem')).toHaveCount(5);
		await expect(sidebar.locator('.home-digest-summary')).toHaveCount(0);
		await expect(sidebar.getByText('このまえ教えてもらった店', { exact: false })).toBeVisible();
	});

	test('止めているあいだは出さない', async ({ page }) => {
		await mock(page, { homeDigest: false });
		await openHome(page);
		await expect(page.getByText('冬の歌')).toBeVisible();
		await expect(card(page, 'sidebar')).toHaveCount(0);
		await expect(page.getByText('おるすばんbotたんのまとめがあります')).toHaveCount(0);
	});

	test('設定と通知設定に並ぶ', async ({ page }) => {
		await mock(page);
		await page.getByRole('link', { name: 'Open bot automation settings' }).click();
		const toggle = page.getByRole('switch', { name: 'おるすばんbotたん' });
		await expect(toggle).toHaveAttribute('aria-checked', 'true');
		await toggle.scrollIntoViewIfNeeded();
		await shot(page, 'settings-bot-automation', true);

		await page.goto('/dev/e2e/home-digest');
		await page.getByRole('link', { name: 'Open notification settings' }).click();
		const notify = page.getByRole('switch', { name: 'おるすばんbotたん' });
		await expect(notify).toHaveAttribute('aria-checked', 'true');
		await expect(page.getByText('1日1回までPushでお知らせします')).toBeVisible();
		await notify.scrollIntoViewIfNeeded();
		await shot(page, 'settings-notifications', true);
	});
});

test.describe('sp', () => {
	test.use({ viewport: { width: 375, height: 812 } });

	test('右ペインの無い幅では、ホームフィードの上に出す', async ({ page }) => {
		await mock(page);
		await openHome(page);
		const feed = card(page, 'feed');
		await expect(feed.getByText('おるすばんbotたん')).toBeVisible();
		const cardBox = await feed.boundingBox();
		const timelinePost = page
			.locator('section.timeline')
			.getByText('ひさしぶりに早起きして散歩した');
		await expect(timelinePost).toBeVisible();
		const firstPost = await timelinePost.boundingBox();
		expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(firstPost!.y);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
			),
		).toBeLessThanOrEqual(0);
		// 先頭の3件だけを出し、残りは「残り n 件を見る」で開く。
		await expect(feed.locator('.home-digest-items > li')).toHaveCount(3);
		await expect(feed.getByText('ひさしぶりに早起きして散歩した')).toHaveCount(0);
		await shot(page, 'sp-home');
		await shot(page, 'sp-home-full', true);
		await feed.getByRole('button', { name: '残り 2 件を見る' }).click();
		await expect(feed.locator('.home-digest-items > li')).toHaveCount(5);
		await expect(feed.getByRole('button', { name: '残り 2 件を見る' })).toHaveCount(0);
		await shot(page, 'sp-home-expanded', true);

		await feed.getByRole('button', { name: 'わかった' }).click();
		await expect(feed).toHaveCount(0);
		await shot(page, 'sp-after-ack');
	});
});
