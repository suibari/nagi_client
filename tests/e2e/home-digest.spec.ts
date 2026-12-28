import { expect, test, type Page } from '@playwright/test';

// FEED-33〜FEED-36・UI-30・PROFILE-26〜28・NOTIFY-19: おるすばんbotたん。人物と本文はすべて合成。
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
	/** サーバーにあるフィードのタブ。指定するとサーバー側を新しいものとして扱う。 */
	feedTabs?: unknown[];
	/** ホームリストの人。既定は botたんだけ（フォローを取り込んでいない）。 */
	members?: unknown[];
	notificationPreferences?: Record<string, { list: boolean; push: boolean }>;
};

async function mock(page: Page, options: Options = {}) {
	const acks: unknown[] = [];
	let current: typeof digest | undefined = digest;
	let digestCalls = 0;
	let notificationPreferences = options.notificationPreferences ?? {};
	let switches: Record<string, boolean> = { ...ALL_ON, homeDigest: options.homeDigest ?? true };
	const puts: Record<string, unknown>[] = [];
	const tabs = options.feedTabs
		? { feedTabs: options.feedTabs, feedTabsUpdatedAt: '2026-12-24T00:00:00.000Z' }
		: { feedTabs: [] };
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
						...tabs,
						notificationPreferences,
						featureSwitches: switches,
					},
				});
			case 'com.suibari.nagi.putPreferences': {
				const body = request.postDataJSON();
				puts.push(body);
				notificationPreferences = body.notificationPreferences ?? notificationPreferences;
				switches = { ...switches, ...body.featureSwitches };
				return route.fulfill({
					json: {
						readPositions: [],
						emojiFavorites: [],
						...tabs,
						notificationPreferences,
						featureSwitches: switches,
					},
				});
			}
			case 'com.suibari.nagi.getPrivateList':
				return route.fulfill({ json: { members: options.members ?? [bot] } });
			case 'com.suibari.nagi.getHomeDigest':
				digestCalls++;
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
	return {
		acks,
		puts,
		clearDigest: () => {
			current = undefined;
		},
		digestCalls: () => digestCalls,
	};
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

	test('ラジオの方が新しくても、未ackのまとめを右ペインに出す（FEED-33）', async ({ page }) => {
		await mock(page, { radioAt: '2026-12-24T04:00:00.000Z' });
		await openHome(page);
		await expect(card(page, 'sidebar').getByText('おるすばんbotたん')).toBeVisible();
		await expect(page.getByText('冬の歌')).toHaveCount(0);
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
		// Push は選ぶまでオフ（NOTIFY-19）。
		const notify = page.getByRole('switch', { name: 'おるすばんbotたん' });
		await expect(notify).toHaveAttribute('aria-checked', 'false');
		await expect(page.getByText('1日1回までPushでお知らせします')).toBeVisible();
		await notify.scrollIntoViewIfNeeded();
		await shot(page, 'settings-notifications', true);
	});

	test('お知らせのリンクから準備のモーダルを開き、その場でそろえる（PROFILE-27・28）', async ({
		page,
	}) => {
		// リストに人はいる・ホームタブなし・Push は未設定（＝オフ）。
		const { puts } = await mock(page, {
			feedTabs: [
				{ id: 'recommended', kind: 'custom', source: 'recommended' },
				{ id: 'global', kind: 'global' },
			],
			members: [bot, people[0], people[1]],
		});
		await page.getByRole('link', { name: 'Start home digest setup' }).click();
		const dialog = page.getByRole('dialog', { name: 'おるすばんbotたんの準備' });
		await expect(dialog).toBeVisible();
		const item = (name: string) => dialog.getByRole('listitem').filter({ hasText: name });
		await expect(dialog.getByRole('listitem')).toHaveCount(3);
		await expect(item('リストに誰かを追加する')).toHaveClass(/finished/);
		// 取り込みはリストが空のときだけ出す。
		await expect(dialog.getByRole('button', { name: 'Blueskyのフォローを取り込む' })).toHaveCount(
			0,
		);
		await expect(item('「ホーム」タブ')).not.toHaveClass(/finished/);
		const push = dialog.getByRole('switch', { name: 'Push通知を受け取る' });
		await expect(push).toHaveAttribute('aria-checked', 'false');
		await shot(page, 'pc-setup-before');

		await item('「ホーム」タブ').getByRole('button', { name: '追加する' }).click();
		await expect(item('「ホーム」タブ')).toHaveClass(/finished/);
		await expect(dialog.getByText('準備ができました。')).toBeVisible();
		// ホームタブは末尾に足し、ほかの並びは変えない。
		await expect
			.poll(() =>
				page.evaluate(() =>
					JSON.parse(
						localStorage.getItem('nagi:feed-tabs:v1.did%3Aplc%3Aplaywright-home-digest') ?? '{}',
					).tabs?.map((tab: { id: string }) => tab.id),
				),
			)
			.toEqual(['recommended', 'global', 'home']);
		await shot(page, 'pc-setup-done');

		// Push はスイッチ。オフに戻すと list・push とも false で保存する。
		await push.click();
		await expect(push).toHaveAttribute('aria-checked', 'true');
		await push.click();
		await expect(push).toHaveAttribute('aria-checked', 'false');
		await expect
			.poll(
				() => puts.filter((body) => body.notificationPreferences).at(-1)?.notificationPreferences,
			)
			.toEqual({ homeDigest: { list: false, push: false } });

		await dialog.getByRole('button', { name: '閉じる' }).click();
		await expect(dialog).toHaveCount(0);
		await expect(page).not.toHaveURL(/setup=/);
	});

	test('リストが空なら、Blueskyのフォローの取り込みを出す', async ({ page }) => {
		await mock(page, { notificationPreferences: { homeDigest: { list: true, push: true } } });
		await page.getByRole('link', { name: 'Start home digest setup' }).click();
		const dialog = page.getByRole('dialog', { name: 'おるすばんbotたんの準備' });
		const list = dialog.getByRole('listitem').filter({ hasText: 'リストに誰かを追加する' });
		await expect(list).not.toHaveClass(/finished/);
		await expect(dialog.getByRole('switch', { name: 'Push通知を受け取る' })).toHaveAttribute(
			'aria-checked',
			'true',
		);
		await shot(page, 'pc-setup-empty-list');
		await list.getByRole('button', { name: 'Blueskyのフォローを取り込む' }).click();
		await expect(page).toHaveURL(/\/settings\/bluesky-bridge\?follows=1/);
		await expect(dialog).toHaveCount(0);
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

	test('画面復帰の再取得で空が返っても、まとめを残す（FEED-33）', async ({ page }) => {
		await page.clock.install();
		const { clearDigest, digestCalls } = await mock(page);
		await openHome(page);
		const feed = card(page, 'feed');
		await expect(feed.getByText('おるすばんbotたん')).toBeVisible();
		const before = digestCalls();
		clearDigest();
		// 60秒スロットル中は画面復帰でも取り直さない（FEED-33）。
		await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
		expect(digestCalls()).toBe(before);
		await page.clock.runFor(61_000);
		await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
		await expect.poll(digestCalls).toBeGreaterThan(before);
		await expect(feed.getByText('おるすばんbotたん')).toBeVisible();
	});

	test('準備のモーダルはスマホの幅でも収まる', async ({ page }) => {
		await mock(page, {
			feedTabs: [{ id: 'global', kind: 'global' }],
		});
		await page.getByRole('link', { name: 'Start home digest setup' }).click();
		const dialog = page.getByRole('dialog', { name: 'おるすばんbotたんの準備' });
		await expect(dialog.getByRole('switch', { name: 'Push通知を受け取る' })).toBeVisible();
		const box = await dialog.boundingBox();
		expect(box!.x).toBeGreaterThanOrEqual(0);
		expect(box!.x + box!.width).toBeLessThanOrEqual(375);
		// 取り込みのボタンで項目名が細く折り返されない。
		const title = await dialog.getByText('リストに誰かを追加する').boundingBox();
		expect(title!.height).toBeLessThan(30);
		await shot(page, 'sp-setup');
	});
});
