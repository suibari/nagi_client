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
								if (mode === 'tying' && /Omikuji|getRecord|putRecord|ensureRecord/.test(path))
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
		record: { year: 2027, slot: 0, title: '合成大吉', items: [] },
	});
});

const items = [
	{ key: 'wish', labelJa: '願望', labelEn: 'Wishes' },
	{ key: 'love', labelJa: '恋愛', labelEn: 'Love' },
];
const readyPaper = {
	year: 2027,
	title: '合成大吉',
	items: items.map((item) => ({ ...item, commentJa: '合成の一言', commentEn: 'Synthetic' })),
	commentJa: '合成の締め',
	commentEn: 'Synthetic closing',
	commentStatus: 'ready',
};
const oldRecord = {
	$type: 'com.suibari.nagi.omikuji',
	year: 2027,
	slot: 4,
	createdAt: '2027-01-01T00:10:00.000Z',
	title: '合成大吉',
	items,
};

/** 自分の紙の紐を返し、控えの読み書きを数える。 */
async function routeOwnBoard(page: Page, mine: Record<string, unknown>, record?: object) {
	await page.clock.setFixedTime(new Date('2027-01-02T00:00:00Z'));
	await page.route('**/xrpc/com.suibari.nagi.getOmikujiBoard?**', (route) =>
		route.fulfill({
			json: {
				year: 2027,
				rows: 3,
				knotsPerRow: 8,
				drawOpen: true,
				knots: [
					{ slot: 10, actor },
					...(mine.slot === undefined ? [] : [{ slot: mine.slot, actor }]),
				],
				reservedSlots: [],
				mine,
			},
		}),
	);
	const repo: { method: string; body?: Record<string, unknown> }[] = [];
	await page.route('**/xrpc/com.atproto.repo.**', (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop() ?? '';
		const body = route.request().postDataJSON() ?? undefined;
		// プロフィールの用意など、おみくじ以外の読み書きはここでは数えない。
		if ((url.searchParams.get('collection') ?? body?.collection) !== 'com.suibari.nagi.omikuji')
			return route.fallback();
		repo.push({ method, body });
		if (method === 'com.atproto.repo.getRecord')
			return record
				? route.fulfill({
						json: {
							uri: 'at://did:plc:viewer-fixture/com.suibari.nagi.omikuji/2027',
							cid: 'bafyreifgf4uaszfwf7ofaualrtvncgu25qrc2qjbnccb4dxvazjbsyg5ou',
							value: record,
						},
					})
				: route.fulfill({
						status: 400,
						json: { error: 'RecordNotFound', message: 'Could not locate record' },
					});
		return route.fulfill({
			json: {
				uri: 'at://did:plc:viewer-fixture/com.suibari.nagi.omikuji/2027',
				cid: 'bafyreihb2qglzmcvbcrvrt5t7jdqckpkdhcucu2mzqdqsk7vojpmxj6aty',
			},
		});
	});
	await page.route('**/xrpc/com.suibari.nagi.ensureRecord', (route) =>
		route.fulfill({ json: { indexed: true } }),
	);
	await page.goto('/hatsunagi');
	await expect(page.locator('.rope-board button').first()).toBeVisible();
	await setViewer(page, 'tying');
	return repo;
}

test('結んだ紙に後から解説が付いたら、控えの紙を書き足す', async ({ page }) => {
	const repo = await routeOwnBoard(
		page,
		{ paper: readyPaper, slot: 4, recordSaved: true },
		oldRecord,
	);
	await expect
		.poll(() => repo.map((call) => call.method))
		.toEqual(['com.atproto.repo.getRecord', 'com.atproto.repo.putRecord']);
	expect(repo[1].body).toMatchObject({
		repo: 'did:plc:viewer-fixture',
		collection: 'com.suibari.nagi.omikuji',
		rkey: '2027',
		swapRecord: 'bafyreifgf4uaszfwf7ofaualrtvncgu25qrc2qjbnccb4dxvazjbsyg5ou',
		record: {
			year: 2027,
			slot: 4,
			createdAt: '2027-01-01T00:10:00.000Z',
			title: '合成大吉',
			items: readyPaper.items,
			commentJa: '合成の締め',
			commentEn: 'Synthetic closing',
		},
	});
	expect(repo[1].body?.record).not.toHaveProperty('commentStatus');
});

test('控えの紙が同じなら書かない', async ({ page }) => {
	const repo = await routeOwnBoard(
		page,
		{ paper: readyPaper, slot: 4, recordSaved: true },
		{
			...oldRecord,
			items: readyPaper.items,
			commentJa: '合成の締め',
			commentEn: 'Synthetic closing',
		},
	);
	await expect.poll(() => repo.length).toBe(1);
	await page.getByRole('button', { name: '自分のおみくじを見る' }).click();
	await expect(page.getByRole('dialog').getByText('合成の締め')).toBeVisible();
	await page.waitForTimeout(500);
	expect(repo.map((call) => call.method)).toEqual(['com.atproto.repo.getRecord']);
});

test('本人が書き換えた控えでも紙は AppView のものを出し、控えを AppView の紙に戻す', async ({
	page,
}) => {
	const repo = await routeOwnBoard(
		page,
		{ paper: readyPaper, slot: 4, recordSaved: true },
		{ ...oldRecord, title: '書き換えた題', commentJa: '書き足した解説' },
	);
	await expect.poll(() => repo.length).toBe(2);
	await page.getByRole('button', { name: '自分のおみくじを見る' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('article', { name: '合成大吉' })).toBeVisible();
	await expect(dialog.getByText('書き換えた題')).toHaveCount(0);
	await expect(dialog.getByText('書き足した解説')).toHaveCount(0);
	expect(repo[1].body?.record).toMatchObject({ title: '合成大吉', commentJa: '合成の締め' });
});

test('控えを消したあとは、控えを読みも書きもしない', async ({ page }) => {
	const repo = await routeOwnBoard(page, { paper: readyPaper, recordSaved: false, removed: true });
	await expect(page.getByText('あなたのおみくじは、紐から外されています。')).toBeVisible();
	await page.waitForTimeout(500);
	expect(repo).toEqual([]);
});

test('引いただけで結んでいない紙は、控えに書かない', async ({ page }) => {
	const repo = await routeOwnBoard(page, { paper: readyPaper, recordSaved: false });
	await expect(page.getByRole('button', { name: 'ここに結ぶ' })).toBeVisible();
	await page.waitForTimeout(500);
	expect(repo).toEqual([]);
});
