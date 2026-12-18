import { expect, test, type Page } from '@playwright/test';

const me = 'did:plc:playwright-bridge';
const PDS = 'https://pds.announcements.example';
const DAY = 24 * 60 * 60_000;
const iso = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const subject = (id: string) => ({
	uri: `at://did:plc:bot/com.suibari.nagi.announcement/${id}`,
	cid: 'bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a',
});
const important = {
	id: 'important',
	importance: 'important',
	publishedAt: iso(-2),
	expiresAt: iso(10),
	title: {
		ja: 'Blueskyとの連携をご利用の方は、許可の更新をお願いします',
		en: 'Please renew permissions if you use the Bluesky connection',
	},
	body: {
		ja: '12月20日以降もBlueskyへの同時投稿を続けるには、設定から許可を更新してください。',
		en: 'To keep cross-posting to Bluesky after December 20, renew your permissions in Settings.',
	},
	links: [
		{ label: { ja: '設定を開く', en: 'Open settings' }, href: '/settings/crosspost' },
		{ label: { ja: '詳しい説明', en: 'Details' }, href: 'https://example.com/details' },
	],
	subject: subject('important'),
};
const normal = {
	id: 'normal',
	importance: 'normal',
	publishedAt: iso(-1),
	expiresAt: iso(10),
	title: { ja: 'アプリのウィジェットに対応しました', en: 'App widgets are now available' },
	body: {
		ja: 'プロフィールに、使っているアプリのウィジェットを表示できます。',
		en: 'You can now show widgets for the apps you use on your profile.',
	},
	links: [],
	subject: subject('normal'),
};
const older = {
	...normal,
	id: 'older',
	publishedAt: iso(-3),
	title: { ja: 'ニュースを日付ごとに見られるようにしました', en: 'Browse news by date' },
	subject: undefined,
};
const oldest = {
	...older,
	id: 'oldest',
	publishedAt: iso(-4),
	title: {
		ja: 'いまのbotたんを画像で保存できるようにしました',
		en: 'Save Bot-tan now as an image',
	},
};
const expired = {
	...normal,
	id: 'expired',
	publishedAt: iso(-40),
	expiresAt: iso(-20),
	title: { ja: 'ブログに本棚を追加しました', en: 'Blogs now have shelves' },
	subject: undefined,
};
const post = {
	uri: 'at://did:plc:bot/com.suibari.nagi.post/1',
	cid: 'c-1',
	author: { did: 'did:plc:bot', handle: 'bot-tan.example', displayName: '全肯定botたん' },
	text: 'きょうもおつかれさま。ゆっくりしていってね',
	createdAt: '2026-12-16T01:00:00.000Z',
	indexedAt: '2026-12-16T01:00:00.000Z',
	reactions: [],
	isBot: true,
	isAffirmation: false,
};

type Options = {
	items?: object[];
	locale?: 'ja' | 'en';
	preferencesStatus?: number;
	reactionsStatus?: number;
};

async function mock(page: Page, options: Options = {}) {
	/** AppView に保存された、閉じた記録。 */
	const closed: string[] = [];
	const state = {
		items: options.items ?? [normal, important, older, oldest, expired],
		offline: false,
	};
	await page.addInitScript(
		(locale) => localStorage.setItem('nagi-locale', locale),
		options.locale ?? 'ja',
	);
	await page.route('https://plc.directory/**', (route) =>
		route.fulfill({
			json: {
				id: me,
				service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }],
			},
		}),
	);
	await page.route('**/xrpc/**', (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const view = () => ({
			readPositions: [],
			emojiFavorites: [],
			feedTabs: [],
			chronicleReadYears: [],
			announcementsClosed: closed,
		});
		switch (url.pathname.split('/').pop()) {
			case 'com.atproto.repo.getRecord':
				return route.fulfill({
					json: {
						uri: `at://${me}/com.suibari.nagi.profile/self`,
						cid: 'bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a',
						value: { displayName: 'わたし', description: '' },
					},
				});
			case 'com.suibari.nagi.getAnnouncements':
				if (state.offline) return route.abort();
				return route.fulfill({ json: { announcements: state.items } });
			case 'com.suibari.nagi.getPreferences':
				if (options.preferencesStatus)
					return route.fulfill({ status: options.preferencesStatus, json: { error: 'Failed' } });
				return route.fulfill({ json: view() });
			case 'com.suibari.nagi.putPreferences':
				closed.push(...(request.postDataJSON().announcementsClosed ?? []));
				return route.fulfill({ json: view() });
			case 'com.suibari.nagi.getAnnouncementReactions':
				if (options.reactionsStatus)
					return route.fulfill({
						status: options.reactionsStatus,
						json: { error: 'not_found', message: 'Not found' },
					});
				return route.fulfill({
					json: {
						items: url.searchParams.getAll('uris').map((uri) => ({
							uri,
							reactions: [{ emoji: '🎉', reactors: [], hasMoreReactors: true }],
						})),
					},
				});
			case 'com.suibari.nagi.getMutes':
				return route.fulfill({ json: { actors: [], tags: [] } });
			case 'com.suibari.nagi.getPrivateList':
				return route.fulfill({ json: { members: [post.author], limit: 200 } });
			case 'com.suibari.nagi.getHomeTimeline':
				return route.fulfill({ json: { botActor: post.author, items: [post], hasMore: false } });
		}
		return route.fulfill({
			json: { items: [], folders: [], uris: [], drafts: [], hasMore: false, actors: [], tags: [] },
		});
	});
	return { closed, state };
}

const bar = (page: Page) => page.getByRole('complementary', { name: 'お知らせ', exact: true });
const card = (page: Page) => page.getByRole('region', { name: 'お知らせ', exact: true });
const signIn = async (page: Page, link = 'Open Home') => {
	await page.goto('/dev/e2e/bluesky-bridge');
	await page.getByRole('link', { name: link }).click();
};
const noOverflow = async (page: Page) =>
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		),
	).toBeLessThanOrEqual(0);

for (const [label, width, height] of [
	['320', 320, 640],
	['sp', 375, 812],
	['tablet', 800, 900],
	['pc', 1280, 900],
] as const) {
	test.describe(label, () => {
		test.use({ viewport: { width, height } });
		const shot = (page: Page, name: string) =>
			page.screenshot({ path: `test-results/announcements/${name}-${label}.png` });

		test('右サイドバーが無い幅ではいちばん上、ある幅では検索の下に1件だけ出し、閉じると次が出る', async ({
			page,
		}) => {
			await mock(page);
			await signIn(page);
			await expect(page.getByText('きょうもおつかれさま').first()).toBeVisible();
			const place = width >= 1180 ? card(page) : bar(page);
			const other = width >= 1180 ? bar(page) : card(page);
			await expect(place).toBeVisible();
			await expect(other).toHaveCount(0);
			await expect(place).toContainText('重要');
			await expect(place).toContainText(important.title.ja);
			const titles = [important, normal, older, oldest].map(({ title }) => title.ja);
			const expectOpen = async (shown: number) => {
				for (const [index, title] of titles.entries())
					await expect(place.getByText(title)).toHaveCount(index === shown ? 1 : 0);
			};
			await expectOpen(0);
			const box = (await place.boundingBox())!;
			if (width >= 1180) {
				const search = (await page.locator('.sidebar-search').boundingBox())!;
				const botNow = page.locator('.bot-now');
				expect(box.y).toBeGreaterThanOrEqual(search.y + search.height);
				if (await botNow.count())
					expect((await botNow.first().boundingBox())!.y).toBeGreaterThan(box.y);
				// ヘッダーだけ枠の端までアクセントの面にし、本文はほかの枠と同じにする（UI-19）。
				const head = (await place.locator('.heading').boundingBox())!;
				expect(head.x).toBe(box.x + 1);
				expect(head.width).toBe(box.width - 2);
				const icon = (await place.locator('.card-badge svg').boundingBox())!;
				const badge = (await place.locator('.card-badge').boundingBox())!;
				expect(Math.abs(icon.x + icon.width / 2 - (badge.x + badge.width / 2))).toBeLessThan(0.5);
			} else {
				expect(box.y).toBe(0);
				// 通常も重要も同じアクセントの面で、36pxの細バーにする（UI-19）。
				expect(box.height).toBeLessThanOrEqual(width <= 480 ? 56 : 37);
				// 共通の .badge などに引きずられず、印のアイコンが円の中央に収まる。
				const badge = (await place.locator('.bar-badge').boundingBox())!;
				const icon = (await place.locator('.bar-badge svg').boundingBox())!;
				expect(badge.x).toBe(box.x + 6 + 12);
				expect(Math.abs(icon.x + icon.width / 2 - (badge.x + badge.width / 2))).toBeLessThan(0.5);
				expect(Math.abs(icon.y + icon.height / 2 - (badge.y + badge.height / 2))).toBeLessThan(0.5);
			}
			await noOverflow(page);
			await shot(page, 'home-important');

			const seen = place.getByRole('button', { name: '見ました' });
			if (width < 1180) {
				// ほかの画面と共通の×で、枠を付けない（UI-19）。
				await expect(seen).toHaveClass(/icon-action/);
				await expect(seen).toHaveCSS('border-top-width', '0px');
				expect(
					await seen
						.locator('*')
						.evaluateAll((all) => all.every((el) => getComputedStyle(el).borderTopWidth === '0px')),
				).toBe(true);
				const target = (await seen.boundingBox())!;
				expect([target.width, target.height]).toEqual([32, 32]);
			}
			await seen.click();
			await expectOpen(1);
			await expect(place.getByText('重要', { exact: true })).toHaveCount(0);
			await shot(page, 'home-normal');
			for (const next of [2, 3]) {
				await seen.click();
				await expectOpen(next);
			}
			await seen.click();
			await expect(place).toHaveCount(0);
			await shot(page, 'home-closed');
		});

		test('過去分の一覧は、期限切れも新しい順に残す', async ({ page }) => {
			await mock(page);
			await signIn(page, 'Open settings');
			const entry = page.getByRole('link', { name: /^お知らせ/ });
			await entry.scrollIntoViewIfNeeded();
			await shot(page, 'settings');
			await entry.click();
			await expect(page).toHaveURL(/\/settings\/announcements$/);
			const items = page.locator('main article');
			await expect(items).toHaveCount(5);
			await expect(items.nth(0)).toContainText(normal.title.ja);
			await expect(items.nth(1)).toContainText(important.title.ja);
			await expect(items.nth(4)).toContainText(expired.title.ja);
			await expect(items.nth(0).getByRole('button', { name: /リアクション/ })).not.toHaveCount(0);
			await noOverflow(page);
			await shot(page, 'list');
		});
	});
}

test('閉じた記録は、別の端末でも効く', async ({ page }) => {
	const { closed } = await mock(page);
	await signIn(page);
	await card(page).getByRole('button', { name: '見ました' }).click();
	await expect.poll(() => closed).toEqual(['important']);
	// 端末の記録を消して開き直す＝別の端末で開くのと同じ。
	await page.evaluate(() => localStorage.clear());
	await signIn(page);
	await expect(card(page)).toContainText(normal.title.ja);
	await expect(page.getByText(important.title.ja)).toHaveCount(0);
});

test('設定を読めなくても、お知らせは届く', async ({ page }) => {
	await mock(page, { preferencesStatus: 500 });
	await signIn(page);
	await expect(card(page)).toContainText(important.title.ja);
});

test('リアクションを読めないときは、リアクションの欄だけを出さない', async ({ page }) => {
	await mock(page, { reactionsStatus: 404 });
	await signIn(page);
	await expect(card(page)).toContainText(important.title.ja);
	await expect(card(page).locator('.announcement-reactions')).toHaveCount(0);
});

test('リアクションは付けられるが、数と送り手を出さない', async ({ page }) => {
	await mock(page);
	await signIn(page);
	const row = card(page).locator('.announcement-reactions');
	await expect(row.getByText('🎉')).toBeVisible();
	await expect(row).not.toContainText(/\d/);
	await expect(row.locator('img[class*="avatar"]')).toHaveCount(0);
	await row.getByRole('button').last().click();
	await expect(row.getByRole('button').last()).toHaveAttribute('aria-expanded', 'true');
});

test.describe('ゲスト', () => {
	for (const width of [375, 1280])
		test(`重要なものだけを出し、トップページには出さない（${width}px）`, async ({ page }) => {
			await page.setViewportSize({ width, height: 812 });
			await mock(page);
			await page.goto('/');
			await expect(page.locator('.landing-main')).toBeVisible();
			await expect(page.locator('html')).not.toHaveAttribute('data-oauth-pending');
			await expect(bar(page).or(card(page))).toHaveCount(0);

			await page.goto('/news');
			const place = width === 1280 ? card(page) : bar(page);
			await expect(place).toContainText(important.title.ja);
			await page.screenshot({ path: `test-results/announcements/guest-${width}.png` });
			if (width === 1280) {
				// 反応は見えるが、追加の操作は出さない。
				await expect(place.locator('.announcement-reactions')).toContainText('🎉');
				await expect(place.locator('.announcement-reactions').getByRole('button')).toHaveCount(0);
			}
			await place.getByRole('button', { name: '見ました' }).click();
			await expect(place).toHaveCount(0);
			await page.reload();
			await expect(page.locator('html')).not.toHaveAttribute('data-oauth-pending');
			await page.waitForTimeout(300);
			await expect(place).toHaveCount(0);

			await page.goto('/settings/announcements');
			await expect(page.locator('main article')).toHaveCount(1);
			await page.goto('/login');
			await page.waitForTimeout(300);
			await expect(bar(page).or(card(page))).toHaveCount(0);
		});
});

test.describe('英語表示', () => {
	test('用意した英訳を出し、自動翻訳だと示して原文を開ける', async ({ page }) => {
		await mock(page, { locale: 'en' });
		await signIn(page);
		const place = page.getByRole('region', { name: 'Announcements', exact: true });
		await expect(place).toContainText(important.title.en);
		await expect(place).toContainText('Automatic translation');
		await expect(place).not.toContainText(important.body.ja);
		await place.getByRole('button', { name: 'Show original' }).click();
		await expect(place).toContainText(important.body.ja);
		await page.screenshot({ path: 'test-results/announcements/english-pc.png' });
	});

	test('スマホのバーでも自動翻訳だと示す', async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 812 });
		await mock(page, { locale: 'en' });
		await signIn(page);
		const place = page.getByRole('complementary', { name: 'Announcements', exact: true });
		await expect(place).toContainText(important.title.en);
		await expect(place).toContainText('Automatic translation');
		await page.screenshot({ path: 'test-results/announcements/english-sp.png' });
	});
});

test('バーから開くと、一覧のそのお知らせへ移る', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 500 });
	await mock(page);
	await signIn(page);
	await bar(page).getByRole('link').click();
	await expect(page).toHaveURL(/\/settings\/announcements#important$/);
	await expect(page.locator('#important')).toBeInViewport();
});

test('一覧の「見ました」で閉じられ、閉じたものと期限切れには出さない', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 812 });
	const { closed } = await mock(page);
	await signIn(page);
	await bar(page).getByRole('link').click();
	const opened = page.locator('#important');
	const seen = opened.getByRole('button', { name: '見ました' });
	await expect(seen).toBeVisible();
	// 開いただけでは閉じない。
	expect(closed).toEqual([]);
	await expect(page.locator('#expired').getByRole('button', { name: '見ました' })).toHaveCount(0);
	await seen.click();
	await expect(seen).toHaveCount(0);
	await expect(opened).toBeFocused();
	await expect(opened).toContainText(important.title.ja);
	await expect(bar(page)).toContainText(normal.title.ja);
	await expect.poll(() => closed).toEqual(['important']);
	await expect(page.locator('#normal').getByRole('button', { name: '見ました' })).toBeVisible();
});

for (const width of [320, 1280])
	test(`本文の書式を、枠でも一覧でも読める（${width}px）`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await mock(page, {
			items: [
				{
					...normal,
					body: {
						ja: '**意見**を聞かせてください。[設定](/settings/crosspost)と[説明](https://example.com/very/long/path)もどうぞ。\n\n- 見られる相手が気になる\n- 初回が怖い\n\n1. 開く\n2. 送る\n\n---\n\nおわり',
						en: 'Tell us your **thoughts**.',
					},
				},
			],
		});
		await signIn(page);
		const check = async (place: ReturnType<typeof card>) => {
			await expect(place.locator('strong')).toHaveText('意見');
			await expect(place.locator('ul li')).toHaveText(['見られる相手が気になる', '初回が怖い']);
			await expect(place.locator('ol li')).toHaveText(['開く', '送る']);
			await expect(place.locator('hr')).toHaveCount(1);
			await expect(place).not.toContainText(/\*\*|\]\(|---/);
			const inside = place.getByRole('link', { name: '設定' });
			await expect(inside).toHaveAttribute('href', '/settings/crosspost');
			await expect(inside).not.toHaveAttribute('target');
			const outside = place.getByRole('link', { name: '説明' });
			await expect(outside).toHaveAttribute('target', '_blank');
			await expect(outside).toHaveAttribute('rel', /noopener/);
			await noOverflow(page);
		};
		if (width === 1280) await check(card(page));
		await page.locator('a[href^="/settings/announcements"]').first().click();
		await check(page.locator('#normal'));
	});

test('AppViewを読めないときは、前に受け取ったお知らせを出す', async ({ page }) => {
	const { state } = await mock(page);
	await signIn(page);
	await expect(card(page)).toContainText(important.title.ja);
	state.offline = true;
	await signIn(page);
	await expect(card(page)).toContainText(important.title.ja);
});

test('一度も受け取っていなければ何も出さず、一覧から読み直せる', async ({ page }) => {
	const { state } = await mock(page);
	state.offline = true;
	await signIn(page);
	await expect(page.getByText('きょうもおつかれさま').first()).toBeVisible();
	await expect(card(page)).toHaveCount(0);
	await page.goto('/settings/announcements');
	const alert = page.locator('main').getByRole('alert');
	await expect(alert).toContainText('読み込めませんでした');
	await expect(page.getByText('お知らせはまだありません。')).toHaveCount(0);
	state.offline = false;
	await alert.getByRole('button', { name: 'もう一度' }).click();
	await expect(page.locator('main article')).not.toHaveCount(0);
	await expect(alert).toHaveCount(0);
});

test('開いたままの画面にも、新しいお知らせが出る', async ({ page }) => {
	await page.clock.install();
	const { state } = await mock(page, { items: [] });
	await signIn(page);
	await expect(page.getByText('きょうもおつかれさま').first()).toBeVisible();
	await expect(card(page)).toHaveCount(0);
	state.items = [normal];
	await page.clock.runFor(10 * 60_000 + 1000);
	await expect(card(page)).toContainText(normal.title.ja);
});
