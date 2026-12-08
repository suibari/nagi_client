import { expect, test } from '@playwright/test';

const A = 'did:plc:account-a';
const B = 'did:plc:account-b';
const key = (did: string, version = 'v2') =>
	`nagi.feed-read-state.home.${version}.${encodeURIComponent(did)}`;
const at = (hour: number) => `2026-12-08T0${hour}:00:00.000Z`;
const item = (hour: number) => ({
	uri: `at://did:plc:other/com.suibari.nagi.post/${hour}`,
	cid: `c${hour}`,
	author: { did: 'did:plc:other', handle: 'other.example', displayName: 'ほかの人' },
	text: `投稿${hour}`,
	createdAt: at(hour),
	indexedAt: at(hour),
	reactions: [],
	isBot: false,
	isAffirmation: false,
});

test.beforeEach(async ({ page }) => {
	await page.addInitScript(
		({ legacy, bKey, seen }) => {
			if (sessionStorage.getItem('seeded')) return;
			sessionStorage.setItem('seeded', '1');
			localStorage.setItem('nagi-locale', 'ja');
			// アカウントで分ける前の共通の既読。どのアカウントにも引き継がれてはいけない。
			localStorage.setItem(legacy, JSON.stringify({ initialized: true, seen }));
			localStorage.setItem(bKey, JSON.stringify({ initialized: true, seen }));
		},
		{
			legacy: 'nagi.feed-read-state.home.v1',
			bKey: key(B),
			seen: { indexedAt: at(1), uri: item(1).uri },
		},
	);
	await page.route('**/xrpc/**', (route) => {
		if (route.request().url().includes('com.suibari.nagi.getHomeTimeline'))
			return route.fulfill({ json: { items: [item(3), item(2), item(1)], hasMore: false } });
		return route.fulfill({ json: {} });
	});
});

test('each account keeps its own home read state (UNREAD-02)', async ({ page }) => {
	await page.goto('/dev/e2e/feed-read-scope');
	await expect(page.getByText('投稿3')).toBeVisible({ timeout: 20_000 });

	// A は初めて開くので、共通の既読（投稿1まで）を使わず、今の先頭より前を既読として始める。
	await expect(page.getByRole('separator', { name: 'ここまで読んだ' })).toHaveCount(0);
	const stored = await page.evaluate(
		([legacy, aKey]) => ({ legacy: localStorage.getItem(legacy), a: localStorage.getItem(aKey) }),
		['nagi.feed-read-state.home.v1', key(A, 'v3')],
	);
	expect(stored.legacy).toBeNull();
	expect(JSON.parse(stored.a ?? '{}').ranges?.[0]?.newest?.indexedAt).toBe(at(3));

	// B へ切り替えると、A が読んだ分ではなく B 自身の既読（投稿1まで）で印が付く。
	await page.getByRole('button', { name: 'Bに切り替え' }).click();
	await expect(page.getByTestId('viewer')).toHaveText(B);
	await expect(page.getByText('投稿3')).toBeVisible();
	// 投稿3・2が未読、投稿1から既読なので、区切り線は投稿2と投稿1の間に出る。
	const order = await page
		.locator('.timeline > *')
		.evaluateAll((nodes) =>
			nodes.map((node) =>
				node.matches('.feed-read-divider')
					? 'divider'
					: (node.textContent ?? '').match(/投稿(\d+)/)?.[1],
			),
		);
	expect(order.filter(Boolean)).toEqual(['3', '2', 'divider', '1']);
});
