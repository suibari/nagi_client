import { expect, test, type Page } from '@playwright/test';

const viewer = 'did:plc:advent-viewer';
const year = 2026;
const calendar = {
	year,
	openedDay: 1,
	cards: [
		{
			year,
			day: 1,
			actor: { did: viewer, handle: 'advent.test' },
			titleJa: '今日のカード',
			commentJa: 'おめでとう',
			publishedAt: '2026-11-30T15:00:00Z',
		},
	],
};

async function mockCalendar(page: Page) {
	await page.clock.setFixedTime(new Date('2026-12-01T12:00:00+09:00'));
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => {
		if (route.request().url().includes('com.atproto.repo.getRecord')) {
			return route.fulfill({
				json: {
					uri: `at://${viewer}/com.suibari.nagi.actor.profile/self`,
					cid: 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi',
					value: { displayName: 'アドカレの利用者' },
				},
			});
		}
		return route.fulfill({
			json: { items: [], count: 0, cards: [], uris: [], actors: [], drafts: [], records: [] },
		});
	});
	await page.route('**/xrpc/com.suibari.nagi.getAdventCalendar?*', (route) =>
		route.fulfill({ json: calendar }),
	);
}

for (const received of [true, false]) {
	test(`アドカレの点は既読取得後に判定する（受け取り済み: ${received}）`, async ({ page }) => {
		await mockCalendar(page);
		const preferences = Promise.withResolvers<void>();
		await page.route('**/xrpc/com.suibari.nagi.getPreferences', async (route) => {
			await preferences.promise;
			await route.fulfill({
				json: received ? { adventRead: { year, lastSeenDay: 1, openedDays: [1] } } : {},
			});
		});

		const dot = page.locator('.side-nav-more button .nav-unread-dot');
		await page.goto('/feed?tab=global');
		await expect(page.getByRole('button', { name: 'もっと見る', exact: true })).toBeVisible();
		await page.evaluate(async (did) => {
			const sessionPath = '/src/lib/oauth/session.svelte.ts';
			const { session } = await import(/* @vite-ignore */ sessionPath);
			session.set({
				did,
				fetchHandler: (path: string, init?: RequestInit) => fetch(path, init),
			});
		}, viewer);

		const noticePath = '/src/lib/advent/notice.svelte.ts';
		try {
			await page.evaluate(async (path) => {
				const { adventCalendar } = await import(/* @vite-ignore */ path);
				await new Promise<void>((resolve) => {
					const unsubscribe = adventCalendar.subscribe((value: typeof calendar | undefined) => {
						if (value) {
							requestAnimationFrame(() => {
								unsubscribe();
								requestAnimationFrame(() => resolve());
							});
						}
					});
				});
			}, noticePath);
			expect.soft(await dot.count()).toBe(0);
		} finally {
			preferences.resolve();
		}

		if (received) {
			await expect
				.poll(() =>
					page.evaluate(async (path) => {
						const { adventReadState } = await import(/* @vite-ignore */ path);
						let lastSeenDay;
						adventReadState.subscribe((state?: { lastSeenDay: number }) => {
							lastSeenDay = state?.lastSeenDay;
						})();
						return lastSeenDay;
					}, noticePath),
				)
				.toBe(1);
			await expect(dot).toHaveCount(0);
		} else {
			await expect(dot).toBeVisible();
		}
	});
}

test('OAuthセッションが変わったら以前の開封演出を閉じる', async ({ page }) => {
	await mockCalendar(page);
	let waitingForNewSession = false;
	const requested = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	await page.route('**/xrpc/com.suibari.nagi.getPreferences', async (route) => {
		if (waitingForNewSession) {
			requested.resolve();
			await release.promise;
			return route.fulfill({ json: { adventRead: { year, lastSeenDay: 1, openedDays: [1] } } });
		}
		return route.fulfill({ json: {} });
	});
	await page.goto('/advent');
	await expect(page.locator('.advent-scene')).toBeVisible();
	const signIn = () =>
		page.evaluate(async (did) => {
			const sessionPath = '/src/lib/oauth/session.svelte.ts';
			const { session, oauthReady } = await import(/* @vite-ignore */ sessionPath);
			session.set({
				did,
				fetchHandler: (path: string, init?: RequestInit) => fetch(path, init),
			});
			oauthReady.set(true);
		}, viewer);

	const letter = page.getByRole('dialog', { name: 'botたんからの手紙' });
	try {
		await signIn();
		await expect(letter).toBeVisible();
		waitingForNewSession = true;
		await signIn();
		await requested.promise;
		await expect(letter).toHaveCount(0);
	} finally {
		release.resolve();
	}
});
