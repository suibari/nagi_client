import { expect, test, type Locator, type Page } from '@playwright/test';

// SEASON-14: 季節イベントの結果をシェアする操作は、結果の持ち主にだけ出す。
const owner = { did: 'did:plc:share-owner', handle: 'owner.test', displayName: '持ち主' };
const other = { did: 'did:plc:share-other', handle: 'other.test', displayName: 'ほかの人' };
const SHARE_LABELS = ['Nagiでシェア', 'Blueskyでシェア', 'Xでシェア', 'リンクをコピー'];
const paper = {
	year: 2027,
	title: '合成大吉',
	items: [
		{ key: 'wish', labelJa: '願望', labelEn: 'Wishes', commentJa: '一言', commentEn: 'Wish' },
		{ key: 'love', labelJa: '恋愛', labelEn: 'Love', commentJa: '一言', commentEn: 'Love' },
	],
	commentJa: '合成の締め',
	commentEn: 'Synthetic closing',
	commentStatus: 'ready',
};
const PRESENT = 'sharePresentToken00000';

/** 応答を差し替え、呼ばれたメソッドを返す。 */
async function mock(page: Page, responses: Record<string, unknown>, locale = 'ja') {
	const methods: string[] = [];
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript((value) => {
		localStorage.setItem('nagi-locale', value);
		const opened: string[] = [];
		Object.assign(window, { __opened: opened });
		window.open = ((url?: string | URL) => {
			opened.push(String(url));
			return null;
		}) as typeof window.open;
	}, locale);
	await page.clock.setFixedTime(new Date('2027-01-02T10:00:00+09:00'));
	await page.route('**/xrpc/**', (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop()!.split('.').pop()!;
		methods.push(method);
		return route.fulfill({
			json: responses[method] ?? { items: [], hasMore: false, feed: [] },
		});
	});
	return methods;
}

/** 画面側の OAuth 復元が終わってから、仮のセッションに替える。 */
async function login(page: Page, did: string) {
	await expect(page.locator('html')).not.toHaveAttribute('data-oauth-pending');
	await page.evaluate(async (viewer) => {
		const path = '/src/lib/oauth/session.svelte.ts';
		const { session, oauthReady } = (await import(
			/* @vite-ignore */ path
		)) as typeof import('../../src/lib/oauth/session.svelte');
		session.set({
			did: viewer,
			fetchHandler: (url: string, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: 'atproto' }),
		} as unknown as NonNullable<Parameters<typeof session.set>[0]>);
		oauthReady.set(true);
	}, did);
}

const shareGroup = (scope: Page | Locator, name = 'シェア') =>
	scope.getByRole('group', { name, exact: true });

/** Bluesky と X の投稿画面へ渡した文とリンク。 */
async function intents(page: Page, group: Locator) {
	await group.getByRole('button', { name: /Bluesky/ }).click();
	await group.getByRole('button', { name: /\bX\b|Xで/ }).click();
	const [bluesky, x] = (
		await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)
	).map((value) => new URL(value));
	expect(bluesky.origin + bluesky.pathname).toBe('https://bsky.app/intent/compose');
	expect(x.origin + x.pathname).toBe('https://x.com/intent/post');
	return {
		bluesky: bluesky.searchParams.get('text'),
		x: { text: x.searchParams.get('text'), url: x.searchParams.get('url') },
	};
}

const board = (extra: object = {}) => ({
	year: 2027,
	rows: 3,
	knotsPerRow: 8,
	drawOpen: true,
	knots: [
		{ slot: 2, actor: other },
		{ slot: 4, actor: owner },
	],
	reservedSlots: [],
	...extra,
});

test('おみくじの公開ページは、本人にだけシェアを出す（SEASON-12）', async ({ page }) => {
	await mock(page, { getOmikuji: { ...paper, actor: owner } });
	await page.goto(`/hatsunagi/${owner.did}?year=2027`);
	await expect(page.getByRole('article', { name: '合成大吉' })).toBeVisible();
	await expect(shareGroup(page)).toHaveCount(0);

	await login(page, other.did);
	await expect(page.getByRole('article', { name: '合成大吉' })).toBeVisible();
	await expect(shareGroup(page)).toHaveCount(0);

	await login(page, owner.did);
	await expect(shareGroup(page).getByRole('button')).toHaveText(SHARE_LABELS);
	const url = `${new URL(page.url()).origin}/hatsunagi/${encodeURIComponent(owner.did)}?year=2027`;
	const text = '初凪のおみくじは「合成大吉」でした';
	expect(await intents(page, shareGroup(page))).toEqual({
		bluesky: `${text}\n${url}`,
		x: { text, url },
	});
});

test('紐から開いた紙は、自分のものにだけシェアを出す（SEASON-12）', async ({ page }) => {
	await mock(page, {
		getOmikujiBoard: board({ mine: { paper, slot: 4, recordSaved: true } }),
		getOmikuji: { ...paper, title: '合成中吉', actor: other },
		getRecord: { uri: 'at://x/y/z', value: {} },
	});
	await page.goto('/hatsunagi');
	const dialog = page.getByRole('dialog');
	const openOther = async () => {
		await page.getByRole('button', { name: 'ほかの人さんのおみくじ' }).click();
		await expect(dialog.getByRole('article', { name: '合成中吉' })).toBeVisible();
		await expect(shareGroup(dialog)).toHaveCount(0);
		await page.keyboard.press('Escape');
	};
	await openOther();
	await login(page, owner.did);
	await expect(page.getByRole('button', { name: '自分のおみくじを見る' })).toBeVisible();
	await openOther();
	for (const name of ['あなたのおみくじ', '自分のおみくじを見る']) {
		await page.getByRole('button', { name }).click();
		await expect(dialog.getByRole('article', { name: '合成大吉' })).toBeVisible();
		await expect(shareGroup(dialog).getByRole('button')).toHaveText(SHARE_LABELS);
		await page.keyboard.press('Escape');
	}
});

test('結ぶ前の自分の紙は、初凪のページへのリンクと画像でシェアできる（SEASON-12）', async ({
	page,
	context,
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const methods = await mock(page, {
		getOmikujiBoard: board({ mine: { paper, recordSaved: false } }),
	});
	await page.goto('/hatsunagi');
	await login(page, owner.did);
	const share = page.locator('section.status .share');
	await expect(share.getByRole('button')).toHaveText([...SHARE_LABELS, '画像を保存']);
	await expect(page.getByRole('button', { name: 'ここに結ぶ' })).toBeVisible();

	const url = `${new URL(page.url()).origin}/hatsunagi`;
	const text = '初凪のおみくじは「合成大吉」でした';
	expect(await intents(page, share)).toEqual({ bluesky: `${text}\n${url}`, x: { text, url } });
	await share.getByRole('button', { name: 'リンクをコピー' }).click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
	const download = page.waitForEvent('download');
	await share.getByRole('button', { name: '画像を保存' }).click();
	expect((await download).suggestedFilename()).toBe('nagi-hatsunagi-2027.png');
	expect(methods.filter((name) => /^(tieOmikuji|putRecord|createRecord)$/.test(name))).toEqual([]);

	await share.getByRole('button', { name: 'Nagiでシェア' }).click();
	await expect(page.getByRole('dialog').getByRole('textbox').first()).toContainText(text);
});

test('結ぶ前のシェアは、英語では文もリンクも英語にする（SEO-07）', async ({ page }) => {
	await mock(page, { getOmikujiBoard: board({ mine: { paper, recordSaved: false } }) }, 'en');
	await page.goto('/hatsunagi');
	await login(page, owner.did);
	const share = page.locator('section.status .share');
	await expect(share.getByRole('button')).toHaveCount(5);
	const url = `${new URL(page.url()).origin}/hatsunagi?lang=en`;
	const text = 'My Hatsunagi fortune: “合成大吉”';
	expect(await intents(page, share)).toEqual({ bluesky: `${text}\n${url}`, x: { text, url } });
});

test('解説を待つ間は画像を保存できず、結ばずに期間が過ぎてもシェアは残る', async ({ page }) => {
	const writing = { ...paper, commentJa: undefined, commentStatus: 'writing' };
	const responses = { getOmikujiBoard: board({ mine: { paper: writing, recordSaved: false } }) };
	await mock(page, responses);
	await page.goto('/hatsunagi');
	await login(page, owner.did);
	const save = page.getByRole('button', { name: '画像を保存' });
	await expect(save).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Nagiでシェア' })).toBeEnabled();
	responses.getOmikujiBoard = board({ drawOpen: false, mine: { paper, recordSaved: false } });
	await expect(save).toBeEnabled({ timeout: 10_000 });
	await expect(page.getByRole('button', { name: 'ここに結ぶ' })).toHaveCount(0);
});

test('ふりかえりの公開ページは、本人にだけシェアを出す（SEASON-07）', async ({ page }) => {
	const view = { actor: owner, year: 2026, status: 'ready', shared: true, review: '合成の総評' };
	await mock(page, { getWrapped: view });
	await page.goto(`/wrapped/${owner.did}/2026`);
	await expect(page.getByText('合成の総評')).toBeVisible();
	await expect(shareGroup(page)).toHaveCount(0);

	await login(page, other.did);
	await expect(page.getByText('合成の総評')).toBeVisible();
	await expect(shareGroup(page)).toHaveCount(0);

	await login(page, owner.did);
	await expect(shareGroup(page).getByRole('button')).toHaveText(SHARE_LABELS);
	const url = new URL(page.url()).origin + new URL(page.url()).pathname;
	const text = '持ち主の2026年のふりかえり';
	expect(await intents(page, shareGroup(page))).toEqual({
		bluesky: `${text}\n${url}`,
		x: { text, url },
	});
});

const calendar = {
	year: 2026,
	openedDay: 25,
	cards: [
		{ day: 1, actor: other },
		{ day: 2, actor: owner },
	].map((card) => ({
		...card,
		year: 2026,
		titleJa: '合成の見出し',
		titleEn: 'Synthetic',
		commentJa: '合成の一言',
		commentEn: 'Synthetic',
		publishedAt: '2026-12-01T00:00:00.000Z',
	})),
	ornaments: [],
};
const openedAll = { advent: { year: 2026, seenDay: 25, openedDays: [1, 2, 25] } };

test('アドカレの日ごとのカードは、本人のものにだけシェアを出す（SEASON-14）', async ({ page }) => {
	await mock(page, { getAdventCalendar: calendar, getPreferences: openedAll });
	const dialog = page.getByRole('dialog');
	const expectShare = async (day: number, count: number) => {
		await page.getByRole('button', { name: new RegExp(`^12月${day}日`) }).click();
		await expect(dialog.getByRole('heading', { level: 2 })).toBeVisible();
		await expect(shareGroup(dialog)).toHaveCount(count);
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
	};
	await page.goto('/advent');
	await expectShare(1, 0);
	await expectShare(2, 0);
	await login(page, owner.did);
	await expectShare(1, 0);
	await expectShare(2, 1);
});

test('シェアされたプレゼントカードは、受け取った本人にだけシェアを出す（SEASON-21）', async ({
	page,
}) => {
	await mock(page, {
		getAdventCalendar: calendar,
		getPreferences: openedAll,
		getAdventPresent: { year: 2026, actor: owner },
	});
	await page.goto(`/advent?present=${PRESENT}`);
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByText('持ち主さんへのクリスマスプレゼント')).toBeVisible();
	await expect(shareGroup(dialog)).toHaveCount(0);
	await login(page, other.did);
	await expect(dialog.getByText('持ち主さんへのクリスマスプレゼント')).toBeVisible();
	await expect(shareGroup(dialog)).toHaveCount(0);
	await login(page, owner.did);
	await expect(shareGroup(dialog).getByRole('button')).toHaveText(SHARE_LABELS);
	expect((await intents(page, shareGroup(dialog))).x.url).toBe(
		`${new URL(page.url()).origin}/advent?present=${PRESENT}`,
	);
});
