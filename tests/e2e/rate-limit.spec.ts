import { expect, test, type Page, type Route } from '@playwright/test';

const me = 'did:plc:playwright-bridge';
const PDS = 'https://pds.rate-limit.example';
const WAITING = '短い時間にアクセスが続いたため、少し待っています。';
const LIMITED = '短い時間にアクセスが続いたため、一時的に制限しています。';

const post = {
	uri: 'at://did:plc:other/com.suibari.nagi.post/1',
	cid: 'cid-1',
	author: { did: 'did:plc:other', handle: 'other.example', displayName: 'ほかの人' },
	text: '読み直して届いた投稿',
	createdAt: '2026-12-16T00:00:00Z',
	indexedAt: '2026-12-16T00:00:00Z',
	reactions: [],
	isBot: false,
	isAffirmation: false,
};
const preferences = { readPositions: [], emojiFavorites: [], feedTabs: [], chronicleReadYears: [] };
const empty = {
	items: [],
	folders: [],
	uris: [],
	drafts: [],
	hasMore: false,
	actors: [],
	tags: [],
};

/** AppView の全体の枠の応答。ヘッダーは、PDSの中継などで読めない場合に合わせて付けない。 */
const refuse = (route: Route) =>
	route.fulfill({
		status: 429,
		json: {
			error: 'RateLimitExceeded',
			message: 'Too many requests, please try again later.',
			retryAfterSeconds: 20,
		},
	});

async function mock(
	page: Page,
	handle: (method: string, route: Route, count: number) => Promise<void> | undefined,
) {
	const counts = new Map<string, number>();
	await page.clock.install({ time: new Date('2026-12-27T03:00:00Z') });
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
		const method = new URL(route.request().url()).pathname.split('/').pop()!;
		const count = (counts.get(method) ?? 0) + 1;
		counts.set(method, count);
		const handled = handle(method, route, count);
		if (handled) return handled;
		if (method === 'com.suibari.nagi.getPreferences') return route.fulfill({ json: preferences });
		if (method === 'com.suibari.nagi.getPrivateList')
			return route.fulfill({ json: { members: [], limit: 200 } });
		return route.fulfill({ json: empty });
	});
	return (method: string) => counts.get(`com.suibari.nagi.${method}`) ?? 0;
}

async function signIn(page: Page) {
	await page.goto('/dev/e2e/bluesky-bridge');
	await expect(page.getByRole('button', { name: 'Start as a new user' })).toBeVisible();
}
async function openFeed(page: Page) {
	await page.evaluate(() => {
		const link = Object.assign(document.createElement('a'), { href: '/feed?tab=global' });
		document.body.append(link);
		link.click();
	});
}

test('starting the app reads preferences once', async ({ page }) => {
	const count = await mock(page, () => undefined);
	await signIn(page);
	// 設定の同期・年表・アドカレ・季節イベントが、それぞれ起動時に読む時期。
	await expect.poll(() => count('getAdventCalendar')).toBeGreaterThan(0);
	await expect.poll(() => count('getChronicle')).toBeGreaterThan(0);
	await page.waitForLoadState('networkidle');
	expect(count('getPreferences')).toBe(1);
});

test('a refused read waits, explains why, and loads once more by itself', async ({ page }) => {
	const count = await mock(page, (method, route, n) => {
		if (method !== 'com.suibari.nagi.getTimeline') return;
		return n === 1 ? refuse(route) : route.fulfill({ json: { ...empty, items: [post] } });
	});
	await signIn(page);
	await openFeed(page);
	await expect(page.getByText(WAITING)).toBeVisible();
	await page.clock.runFor(19_000);
	expect(count('getTimeline')).toBe(1);
	await page.clock.runFor(7_000);
	await expect(page.getByText(post.text)).toBeVisible();
	await expect(page.getByText(WAITING)).toHaveCount(0);
	expect(count('getTimeline')).toBe(2);
});

test('a read refused twice stops with guidance in the display language', async ({ page }) => {
	const count = await mock(page, (method, route) =>
		method === 'com.suibari.nagi.getTimeline' ? refuse(route) : undefined,
	);
	await signIn(page);
	await openFeed(page);
	await expect(page.getByText(WAITING)).toBeVisible();
	await page.clock.runFor(26_000);
	await expect(page.locator('.state.error')).toContainText(LIMITED);
	await expect(page.getByText(WAITING)).toHaveCount(0);
	expect(count('getTimeline')).toBe(2);
});

test('follow import waits and continues from the person that was refused', async ({ page }) => {
	const names = ['alice', 'bob', 'carol'];
	const added: string[] = [];
	let profiles = 0;
	await mock(page, (method, route, n) => {
		if (method === 'com.atproto.repo.listRecords')
			return route.fulfill({
				json: {
					records: names.map((name) => ({
						uri: `at://${me}/app.bsky.graph.follow/${name}`,
						value: { subject: `did:plc:${name}` },
					})),
				},
			});
		if (method === 'com.suibari.nagi.getProfiles') {
			profiles++;
			if (n === 1) return refuse(route);
			return route.fulfill({
				json: {
					actors: names.map((name) => ({
						did: `did:plc:${name}`,
						handle: `${name}.example`,
						displayName: name,
					})),
				},
			});
		}
		if (method === 'com.suibari.nagi.setPrivateListMember') {
			if (n === 2) return refuse(route);
			const { memberDid } = route.request().postDataJSON();
			added.push(memberDid);
			return route.fulfill({ json: { memberDid, included: true } });
		}
	});
	await signIn(page);
	await page.getByRole('link', { name: 'Open bridge settings' }).click();
	await page.getByRole('button', { name: 'Blueskyのフォローを読み込む' }).click();
	await expect(page.getByText('1分ほどで続きから自動的に再開します。')).toBeVisible();
	await page.clock.runFor(26_000);
	await page.getByRole('button', { name: 'ホームに追加', exact: true }).click();
	await expect(page.getByText('1/3人を追加しました。')).toBeVisible();
	await page.clock.runFor(26_000);
	await expect(page.getByText('3人をホームに追加しました。')).toBeVisible();
	expect(profiles).toBe(2);
	expect(added).toEqual(names.map((name) => `did:plc:${name}`));
});
