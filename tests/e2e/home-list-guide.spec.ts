import { expect, test, type Page } from '@playwright/test';

const me = 'did:plc:playwright-bridge';
const PDS = 'https://pds.bridge.example';
const bot = {
	did: 'did:plc:bot',
	handle: 'bot-tan.example',
	displayName: '全肯定botたん',
	isBot: true,
};
const alice = { did: 'did:plc:alice', handle: 'alice.example', displayName: 'ありす' };
const bob = { did: 'did:plc:bob', handle: 'bob.example', displayName: 'ぼぶ' };
const post = (author: typeof alice, id: string, text: string) => ({
	uri: `at://${author.did}/com.suibari.nagi.post/${id}`,
	cid: `c-${id}`,
	author,
	text,
	createdAt: '2026-12-16T01:00:00.000Z',
	indexedAt: '2026-12-16T01:00:00.000Z',
	reactions: [],
	isBot: author.did === bot.did,
	isAffirmation: false,
});

type Options = {
	members?: (typeof alice)[];
	listStatus?: number;
	profilesStatus?: number;
	/** 最初の追加だけ 429 を返す。 */
	busyOnce?: boolean;
	/** Nagi のプロフィールがまだ無い（新しく始めた人）。 */
	newUser?: boolean;
};

async function mock(page: Page, options: Options = {}) {
	const members = [...(options.members ?? [])];
	const saved: { feedTabs?: { id: string }[] }[] = [];
	let busy = options.busyOnce ?? false;
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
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
		switch (url.pathname.split('/').pop()) {
			case 'com.atproto.repo.listRecords':
				return route.fulfill({
					json: {
						records:
							url.searchParams.get('collection') === 'app.bsky.graph.follow'
								? [alice, bob].map(({ did }) => ({ uri: '', cid: 'c', value: { subject: did } }))
								: [],
					},
				});
			case 'com.atproto.repo.getRecord':
				return url.searchParams.get('collection') === 'com.suibari.nagi.profile' && !options.newUser
					? route.fulfill({
							json: {
								uri: `at://${me}/com.suibari.nagi.profile/self`,
								cid: 'bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a',
								value: { displayName: 'わたし', description: '' },
							},
						})
					: route.fulfill({
							status: 400,
							json: { error: 'RecordNotFound', message: 'Could not locate record' },
						});
			case 'com.atproto.repo.putRecord':
				return route.fulfill({
					json: {
						uri: `at://${me}/com.suibari.nagi.profile/self`,
						cid: 'bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a',
					},
				});
			case 'com.suibari.nagi.getPreferences':
				return route.fulfill({
					json: { readPositions: [], emojiFavorites: [], feedTabs: [], chronicleReadYears: [] },
				});
			case 'com.suibari.nagi.putPreferences': {
				const body = request.postDataJSON();
				saved.push(body);
				return route.fulfill({
					json: {
						readPositions: [],
						emojiFavorites: [],
						feedTabs: body.feedTabs ?? [],
						feedTabsUpdatedAt: body.feedTabsUpdatedAt,
						chronicleReadYears: [],
					},
				});
			}
			case 'com.suibari.nagi.getPrivateList':
				if (options.listStatus)
					return route.fulfill({ status: options.listStatus, json: { error: 'Failed' } });
				return route.fulfill({ json: { members, limit: 200 } });
			case 'com.suibari.nagi.setPrivateListMember': {
				if (busy) {
					busy = false;
					return route.fulfill({
						status: 429,
						json: { error: 'RateLimitExceeded', retryAfterSeconds: 1 },
					});
				}
				const { memberDid } = request.postDataJSON();
				members.push(memberDid === alice.did ? alice : bob);
				return route.fulfill({ json: { memberDid, included: true } });
			}
			case 'com.suibari.nagi.getProfiles':
				if (options.profilesStatus)
					return route.fulfill({
						status: options.profilesStatus,
						json: { error: 'ScopeMissingError', message: 'Missing required scope' },
					});
				return route.fulfill({
					json: {
						actors: [alice, bob].filter((a) => url.searchParams.getAll('actors').includes(a.did)),
					},
				});
			case 'com.suibari.nagi.getMutes':
				return route.fulfill({ json: { actors: [], tags: [] } });
			case 'com.suibari.nagi.getHomeTimeline':
				return route.fulfill({
					json: {
						botActor: bot,
						items: [
							...members.map((a) => post(a, a.did.slice(8), `${a.displayName}の投稿です`)),
							post(bot, 'bot1', 'きょうもおつかれさま。ゆっくりしていってね'),
						],
						hasMore: false,
					},
				});
		}
		return route.fulfill({
			json: { items: [], folders: [], uris: [], drafts: [], hasMore: false, actors: [], tags: [] },
		});
	});
	return { saved, members };
}

const guide = (page: Page) =>
	page.getByRole('complementary', { name: 'ホームで見る人を選んでみませんか？' });
const start = async (page: Page, link: string) => {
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
	['sp', 375, 812],
	['pc', 1280, 900],
] as const) {
	test.describe(label, () => {
		test.use({ viewport: { width, height } });
		const shot = (page: Page, name: string, fullPage = false) =>
			page.screenshot({ path: `test-results/home-list-guide/${name}-${label}.png`, fullPage });

		test('ホームの案内から取り込むと、ホームに反映されて案内が消える', async ({ page }) => {
			await mock(page);
			await start(page, 'Open Home');
			await expect(page.getByText('きょうもおつかれさま')).toBeVisible();
			await expect(guide(page)).toBeVisible();
			await noOverflow(page);
			await shot(page, 'home-guide');

			await guide(page).getByRole('link', { name: 'Blueskyのフォローを取り込む' }).click();
			await expect(page).toHaveURL(/\/settings\/bluesky-bridge\?follows=1$/);
			await expect(page.getByRole('checkbox', { name: 'ありすをホームに追加する' })).toBeChecked();
			await page.getByRole('button', { name: 'ホームに追加' }).scrollIntoViewIfNeeded();
			await shot(page, 'follow-import');
			await page.getByRole('button', { name: 'ホームに追加' }).click();
			await expect(page.getByText('2人をホームに追加しました。')).toBeVisible();

			await page.goBack();
			await expect(page.getByText('ありすの投稿です')).toBeVisible();
			await expect(guide(page)).toHaveCount(0);
			await shot(page, 'home-after-import');
		});

		test('記録の無い人も、設定からチュートリアルを開き直せる', async ({ page }) => {
			await mock(page);
			await start(page, 'Open settings');
			const item = page.getByRole('button', { name: /Nagiのはじめかた/ });
			await item.scrollIntoViewIfNeeded();
			await shot(page, 'settings-tutorial');
			await item.click();
			const dialog = page.getByRole('dialog', { name: 'Nagiのはじめかた' });
			await expect(dialog).toBeVisible();
			await expect(dialog.getByLabel(/3つ中/)).toHaveCount(0);
			await noOverflow(page);
			await shot(page, 'tutorial');
			await dialog.getByRole('link', { name: 'フォローを取り込む' }).click();
			await expect(page).toHaveURL(/\/settings\/bluesky-bridge\?follows=1$/);
			await expect(dialog).toHaveCount(0);
		});

		test('紹介ページで、フォローの代わりに選べると案内する', async ({ page }) => {
			await mock(page);
			await page.goto('/about');
			const step = page.getByText('代わりに「ホームで見る人」で、見たい人を選べます');
			await step.scrollIntoViewIfNeeded();
			await expect(step).toBeVisible();
			await shot(page, 'about-steps');
			const feature = page.getByRole('link', { name: /フォローの代わりに、見たい人を選べます/ });
			await expect(feature).toHaveAttribute('href', '/settings/home-list');
			await feature.scrollIntoViewIfNeeded();
			await noOverflow(page);
			await shot(page, 'about-feature');
		});

		test('新しく始めた人はホームが先頭で、設定として保存される', async ({ page }) => {
			const { saved } = await mock(page, { newUser: true });
			await page.goto('/dev/e2e/bluesky-bridge');
			await page.getByRole('button', { name: '今はしない' }).click();
			await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
			await expect
				.poll(() => saved.flatMap((body) => (body.feedTabs ? [body.feedTabs] : [])))
				.toHaveLength(1);
			expect(saved.find((body) => body.feedTabs)!.feedTabs!.map((tab) => tab.id)).toEqual([
				'home',
				'recommended',
				'global',
			]);
			await page.getByRole('link', { name: 'フィード', exact: true }).first().click();
			await expect(page.locator('.feed-tabs .feed-tab')).toHaveText([
				'ホーム',
				'おすすめ',
				'グローバル',
			]);
			await expect(page.locator('.feed-tabs .feed-tab.active')).toHaveText('ホーム');
			await expect(guide(page)).toBeVisible();
			await shot(page, 'new-user-tabs');
		});
	});
}

test('閉じた案内は、開き直しても出さない', async ({ page }) => {
	await mock(page);
	await start(page, 'Open Home');
	await guide(page).getByRole('button', { name: 'この案内を閉じる' }).click();
	await expect(guide(page)).toHaveCount(0);
	await start(page, 'Open Home');
	await expect(page.getByText('きょうもおつかれさま')).toBeVisible();
	await expect(guide(page)).toHaveCount(0);
});

for (const [name, options] of [
	['1人でも加えていれば', { members: [alice] }],
	['ホームリストを読めなければ', { listStatus: 500 }],
] as const) {
	test(`${name}案内を出さない`, async ({ page }) => {
		const list = page.waitForResponse('**/xrpc/com.suibari.nagi.getPrivateList');
		await mock(page, options as Options);
		await start(page, 'Open Home');
		await list;
		await expect(page.getByText('きょうもおつかれさま')).toBeVisible();
		await expect(guide(page)).toHaveCount(0);
	});
}

test('権限が足りないときは、読み込みの失敗と分けて許可の更新を示す', async ({ page }) => {
	await mock(page, { profilesStatus: 403 });
	await start(page, 'Open Home');
	await guide(page).getByRole('link', { name: 'Blueskyのフォローを取り込む' }).click();
	await expect(page.getByRole('button', { name: '許可を更新する' })).toBeVisible();
	await expect(page.getByText('フォローを読み込めませんでした')).toHaveCount(0);
});

test('取り込みの途中で混み合っても、待ってから最後まで続ける', async ({ page }) => {
	const { members } = await mock(page, { busyOnce: true });
	await start(page, 'Open Home');
	await guide(page).getByRole('link', { name: 'Blueskyのフォローを取り込む' }).click();
	await page.getByRole('button', { name: 'ホームに追加' }).click();
	await expect(page.getByText('1分ほど待ってから続きを再開します。')).toBeVisible();
	await expect(page.getByText('2人をホームに追加しました。')).toBeVisible({ timeout: 10_000 });
	expect(members.map(({ did }) => did)).toEqual([alice.did, bob.did]);
});
