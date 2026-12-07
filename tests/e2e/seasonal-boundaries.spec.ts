import { expect, test, type Page } from '@playwright/test';

const actor = {
	did: 'did:plc:seasonal-fixture',
	handle: 'seasonal.test',
	displayName: '合成データ',
};
const ownerWrapped = {
	actor,
	year: 2026,
	status: 'ready',
	shared: false,
	review: '本人だけの合成ふりかえり',
};

// 画面側の OAuth 復元が終わる前に差し込むと、復元結果で上書きされる。
async function waitForOAuth(page: Page) {
	await expect(page.locator('html')).not.toHaveAttribute('data-oauth-pending');
}

async function setViewer(page: Page, mode: 'owner' | 'muting' | 'tying' | 'guest') {
	await waitForOAuth(page);
	await page.evaluate(
		async ({ mode, actor, ownerWrapped }) => {
			const sessionModule = '/src/lib/oauth/session.svelte.ts';
			const mutesModule = '/src/lib/mute/mutes.svelte.ts';
			const { session, oauthReady } = (await import(
				/* @vite-ignore */ sessionModule
			)) as typeof import('../../src/lib/oauth/session.svelte');
			const { mutes } = (await import(
				/* @vite-ignore */ mutesModule
			)) as typeof import('../../src/lib/mute/mutes.svelte');
			session.set(
				mode === 'guest'
					? null
					: ({
							did: mode === 'owner' ? actor.did : 'did:plc:viewer-fixture',
							fetchHandler: async (path: string, init?: RequestInit) => {
								if (path.includes('getWrapped')) return Response.json(ownerWrapped);
								if (mode === 'tying' && /Omikuji|putRecord|ensureRecord/.test(path))
									return fetch(path, init);
								return Response.json({}, { status: 403 });
							},
						} as unknown as NonNullable<Parameters<typeof session.set>[0]>),
			);
			if (mode === 'muting') mutes.actors = [actor];
			oauthReady.set(true);
		},
		{ mode, actor, ownerWrapped },
	);
}

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/*', (route) => {
		const { hostname } = new URL(route.request().url());
		return hostname === '127.0.0.1' ? route.continue() : route.abort();
	});
});

test('公開URLを開いたままログアウトしたら本人用のふりかえりを破棄する', async ({ page }) => {
	// PUBLIC_APPVIEW_DIRECT=true の開発環境では fetchHandler を通らず、閲覧者は x-viewer-did で届く。
	await page.route('**/xrpc/com.suibari.nagi.getWrapped?**', (route) =>
		route.request().headers()['x-viewer-did'] === actor.did
			? route.fulfill({ json: ownerWrapped })
			: route.fulfill({ status: 404, json: {} }),
	);
	await page.goto(`/wrapped/${actor.did}/2026`);
	await expect(page.getByText('このふりかえりは見られません。')).toBeVisible();
	await setViewer(page, 'owner');
	await expect(page.getByText('本人だけの合成ふりかえり')).toBeVisible();
	await setViewer(page, 'guest');
	await expect(page.getByText('このふりかえりは見られません。')).toBeVisible();
	await expect(page.getByText('本人だけの合成ふりかえり')).toHaveCount(0);
});

test('公開の紐でもミュートした相手の紙を伏せる', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2027-01-02T00:00:00Z'));
	await page.route('**/xrpc/com.suibari.nagi.getOmikujiBoard?**', (route) =>
		route.fulfill({
			json: {
				year: 2027,
				rows: 3,
				knotsPerRow: 8,
				drawOpen: true,
				knots: [{ slot: 2, actor }],
				reservedSlots: [],
			},
		}),
	);
	let paperReads = 0;
	await page.route('**/xrpc/com.suibari.nagi.getOmikuji?**', (route) => {
		paperReads++;
		return route.fulfill({ status: 404, json: {} });
	});
	await page.goto('/hatsunagi');
	await expect(page.locator('.rope-board button').first()).toBeVisible();
	await setViewer(page, 'muting');
	await page.getByRole('button', { name: 'ミュートしている人のおみくじ' }).click();
	await expect(
		page.getByText('ミュートしている人のおみくじのため表示していません。'),
	).toBeVisible();
	await expect(page.getByRole('button', { name: '合成データさんのおみくじ' })).toHaveCount(0);
	expect(paperReads).toBe(0);
});

test('結ぶ応答を待つ間に選択を変えても、割り当て済みの結び目を保存する', async ({ page }) => {
	await page.clock.setFixedTime(new Date('2027-01-02T00:00:00Z'));
	const paper = { year: 2027, title: '合成大吉', items: [], commentStatus: 'ready' };
	await page.route('**/xrpc/com.suibari.nagi.getOmikujiBoard?**', (route) =>
		route.fulfill({
			json: {
				year: 2027,
				rows: 3,
				knotsPerRow: 8,
				drawOpen: true,
				knots: [],
				reservedSlots: [],
				mine: { paper, recordSaved: false },
			},
		}),
	);
	let finishTie!: () => void;
	const waiting = new Promise<void>((resolve) => (finishTie = resolve));
	await page.route('**/xrpc/com.suibari.nagi.tieOmikuji', async (route) => {
		const { slot } = route.request().postDataJSON();
		await waiting;
		await route.fulfill({ json: { paper, slot, recordSaved: false } });
	});
	await page.route('**/xrpc/com.atproto.repo.putRecord', (route) =>
		route.fulfill({
			json: {
				uri: 'at://did:plc:viewer-fixture/com.suibari.nagi.omikuji/2027',
				cid: 'bafyreifgf4uaszfwf7ofaualrtvncgu25qrc2qjbnccb4dxvazjbsyg5ou',
			},
		}),
	);
	await page.route('**/xrpc/com.suibari.nagi.ensureRecord', (route) =>
		route.fulfill({ json: { indexed: true } }),
	);
	await page.goto('/hatsunagi');
	await expect(page.locator('.rope-board button').first()).toBeVisible();
	await setViewer(page, 'tying');
	await expect(page.getByText('合成大吉')).toBeVisible();
	await page.locator('.rope-board button').nth(0).click();
	const tie = page.waitForRequest('**/xrpc/com.suibari.nagi.tieOmikuji');
	await page.getByRole('button', { name: 'ここに結ぶ' }).click();
	await tie;
	await page.locator('.rope-board button').nth(1).click();
	const write = page.waitForRequest('**/xrpc/com.atproto.repo.putRecord');
	finishTie();
	expect((await write).postDataJSON()).toMatchObject({
		repo: 'did:plc:viewer-fixture',
		rkey: '2027',
		record: { year: 2027, slot: 0 },
	});
});
