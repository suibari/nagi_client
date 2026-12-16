import { expect, test, type Page } from '@playwright/test';

// 使っているアプリの自動表示（PROFILE-13〜15）。

const OWNER = 'did:plc:profile-apps-owner';
const VIEWER = 'did:plc:profile-apps-viewer';
const DIARY = `at://${OWNER}/com.suibari.trilinesat.diary/3diary`;
const now = new Date(Date.now() - 2 * 60 * 60_000).toISOString();

const APPS = [
	{
		id: 'trilinesat',
		uri: DIARY,
		createdAt: now,
		lines: [{ text: '朝の散歩が気持ちよかった' }, { text: 'パンがおいしかった' }],
	},
	{
		id: 'meyasuat',
		boxUrl: 'https://meyasuat.suibari.com/u/owner.example',
		url: 'https://meyasuat.suibari.com/u/owner.example/m/01234567-89ab-cdef-0123-456789abcdef',
		question: '好きな飲み物は何ですか？',
		answer: 'ほうじ茶です。',
		createdAt: now,
	},
	{
		id: 'attrpg',
		character: {
			name: '凪野ソラ',
			job: 'detective',
			url: `https://attrpg.suibari.com/c/${OWNER}/3char`,
		},
		result: { outcome: 'clear', intro: '霧の灯台', createdAt: now },
	},
];

type Options = { apps?: unknown[]; ids?: string[]; contentStatus?: number; saveStatus?: number };

async function mock(page: Page, options: Options = {}) {
	const { apps = APPS, ids = ['trilinesat', 'meyasuat', 'attrpg'] } = options;
	const state = { shown: true as boolean | undefined, saves: [] as unknown[], contentCalls: 0 };
	await page.route('**/xrpc/**', (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop();
		const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
		const visible = state.shown !== false;
		if (method === 'com.suibari.nagi.getProfile')
			return json({
				profile: {
					did: OWNER,
					handle: 'owner.example',
					displayName: 'そら',
					tagline: '静かな夜が好きな人。',
					...(visible && ids.length ? { apps: ids } : {}),
				},
				feed: {
					items: [
						{
							uri: `at://${OWNER}/com.suibari.nagi.post/1`,
							cid: 'bafy-1',
							author: { did: OWNER, handle: 'owner.example', displayName: 'そら' },
							text: '今日の投稿',
							createdAt: now,
							indexedAt: now,
							isBot: false,
							isAffirmation: false,
							reactions: [],
						},
					],
					hasMore: false,
				},
			});
		if (method === 'com.suibari.nagi.getProfileApps') {
			state.contentCalls++;
			return options.contentStatus
				? json({ error: 'internal' }, options.contentStatus)
				: json({ apps: visible ? apps : [] });
		}
		if (method === 'com.suibari.nagi.getPreferences')
			return json({
				readPositions: [],
				emojiFavorites: [],
				feedTabs: [],
				...(state.shown === undefined ? {} : { showProfileApps: state.shown }),
			});
		if (method === 'com.suibari.nagi.putPreferences') {
			const input = route.request().postDataJSON();
			if (input.showProfileApps === undefined) return json({});
			state.saves.push(input);
			if (options.saveStatus) return json({ error: 'internal' }, options.saveStatus);
			state.shown = input.showProfileApps;
			return json({ showProfileApps: state.shown });
		}
		if (method === 'com.atproto.repo.getRecord')
			return json({
				uri: `at://${OWNER}/com.suibari.nagi.profile/self`,
				cid: 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi',
				value: { $type: 'com.suibari.nagi.profile', displayName: 'そら', description: '' },
			});
		return json({
			members: [],
			drafts: [],
			items: [],
			cards: [],
			folders: [],
			uris: [],
			actors: [],
			records: [],
			count: 0,
		});
	});
	return state;
}

const signIn = (page: Page, did: string) =>
	page.evaluate(async (did) => {
		const modulePath = '/src/lib/oauth/session.svelte.ts';
		const { session } = await import(/* @vite-ignore */ modulePath);
		session.set({
			did,
			fetchHandler: (url: string, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: '' }),
		});
	}, did);

const app = (page: Page, id: string) => page.locator(`[data-app="${id}"]`);

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		if (!localStorage.getItem('nagi-locale')) localStorage.setItem('nagi-locale', 'ja');
	});
});

test('未ログインではアプリの中身を出し、日記はNagiのスレッドへつなぐ（PROFILE-14）', async ({
	page,
}) => {
	await mock(page);
	await page.goto(`/profile/${OWNER}`);
	const section = page.getByRole('region', { name: '使っているアプリ' });
	await expect(section.locator('[data-app]')).toHaveCount(3);
	await expect(app(page, 'trilinesat').getByRole('link', { name: /散歩/ })).toHaveAttribute(
		'href',
		`/thread/${OWNER}/3diary?diary`,
	);
	await expect(app(page, 'trilinesat').getByRole('link', { name: /開く/ })).toHaveAttribute(
		'href',
		'https://trilinesat.suibari.com',
	);
	await expect(app(page, 'meyasuat').getByRole('link', { name: /ほうじ茶/ })).toHaveAttribute(
		'href',
		APPS[1].url!,
	);
	await expect(app(page, 'meyasuat').getByRole('link', { name: '質問箱を開く' })).toHaveAttribute(
		'href',
		APPS[1].boxUrl!,
	);
	await expect(app(page, 'attrpg')).toContainText('凪野ソラ');
	await expect(app(page, 'attrpg')).toContainText('探偵');
	await expect(app(page, 'attrpg')).toContainText('生還');
	await expect(app(page, 'attrpg')).toContainText('霧の灯台');
	await expect(section).not.toContainText('com.suibari');
	await expect(section.getByRole('link', { name: '表示の設定' })).toHaveCount(0);
});

test('ログイン中は日記をDIDヒント付きでTriLinesAtへつなぐ（AUTH-06）', async ({ page }) => {
	const state = await mock(page);
	await page.goto(`/profile/${OWNER}`);
	await expect(app(page, 'trilinesat')).toBeVisible();
	await signIn(page, VIEWER);
	const link = app(page, 'trilinesat').getByRole('link', { name: /散歩/ });
	await expect(link).toHaveAttribute(
		'href',
		`https://trilinesat.suibari.com/entry/${OWNER}/3diary?did=${encodeURIComponent(VIEWER)}`,
	);
	await expect(link).toHaveAttribute('target', '_blank');
	await expect(page.getByRole('link', { name: '表示の設定' })).toHaveCount(0);
	expect(state.contentCalls).toBe(1);
});

test('中身を取得できないときは名前とリンクだけを出す（PROFILE-13）', async ({ page }) => {
	await mock(page, { ids: ['meyasuat', 'future'], contentStatus: 500 });
	await page.goto(`/profile/${OWNER}`);
	await expect(app(page, 'meyasuat')).toHaveText('めやすあっと');
	await expect(page.locator('[data-app]')).toHaveCount(1);
});

test('使っているアプリが無ければ見出しを出さず、中身も取りに行かない（PROFILE-13）', async ({
	page,
}) => {
	const state = await mock(page, { ids: [] });
	await page.goto(`/profile/${OWNER}`);
	await expect(page.getByText('今日の投稿')).toBeVisible();
	await expect(page.getByText('使っているアプリ')).toHaveCount(0);
	expect(state.contentCalls).toBe(0);
});

test('英語表示では冒険の題を出さない（PROFILE-14）', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'en'));
	await mock(page);
	await page.goto(`/profile/${OWNER}`);
	await expect(page.getByRole('region', { name: 'Apps I use' })).toBeVisible();
	await expect(app(page, 'attrpg')).toContainText('Detective');
	await expect(app(page, 'attrpg')).toContainText('Survived');
	await expect(app(page, 'attrpg')).not.toContainText('霧の灯台');
});

test('ホバーの名刺にアイコンを出す（PROFILE-13）', async ({ page }) => {
	await mock(page);
	await page.goto(`/profile/${OWNER}`);
	await page.getByText('今日の投稿').waitFor();
	await page.locator('a.avatar-link').first().hover();
	const icons = page.locator('.hover-card').getByRole('list', { name: '使っているアプリ' });
	await expect(icons.getByRole('img')).toHaveCount(3);
	await expect(icons.getByRole('img', { name: 'めやすあっと' })).toBeVisible();
});

test('自分の見出しから設定を開いて表示を止め、戻せる（PROFILE-15）', async ({ page }) => {
	const state = await mock(page);
	await page.goto(`/profile/${OWNER}`);
	await expect(app(page, 'trilinesat')).toBeVisible();
	await signIn(page, OWNER);
	await page.getByRole('link', { name: '表示の設定' }).click();
	await expect(page).toHaveURL(/\/settings\/profile#apps$/);
	const toggle = page.getByRole('switch', { name: 'プロフィールに表示する' });
	await expect(toggle).toBeInViewport();
	await expect(toggle).toHaveAttribute('aria-checked', 'true');
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-checked', 'false');
	await expect.poll(() => state.saves).toEqual([{ showProfileApps: false }]);

	await page.goBack();
	await expect(page.getByText('今日の投稿')).toBeVisible();
	await expect(page.getByText('使っているアプリ')).toHaveCount(0);
	await page.locator('a.avatar-link').first().hover();
	await expect(page.locator('.hover-card')).toBeVisible();
	await expect(page.locator('.hover-card .bc-apps')).toHaveCount(0);

	await page.goForward();
	await expect(toggle).toHaveAttribute('aria-checked', 'false');
	await toggle.click();
	await expect.poll(() => state.saves.length).toBe(2);
	expect(state.saves[1]).toEqual({ showProfileApps: true });
});

test('保存に失敗したらスイッチを戻す（PROFILE-15）', async ({ page }) => {
	await mock(page, { saveStatus: 500 });
	await page.goto('/settings/profile');
	await signIn(page, OWNER);
	const toggle = page.getByRole('switch', { name: 'プロフィールに表示する' });
	await expect(toggle).toBeEnabled();
	await toggle.click();
	await expect(page.getByRole('alert')).toHaveText(
		'保存できませんでした。もう一度お試しください。',
	);
	await expect(toggle).toHaveAttribute('aria-checked', 'true');
});

test('AppViewが設定を持たないときはスイッチを押せない（PROFILE-15）', async ({ page }) => {
	const state = await mock(page);
	state.shown = undefined;
	await page.goto('/settings/profile');
	await signIn(page, OWNER);
	await expect(page.getByRole('alert')).toHaveText('この設定は準備中です。');
	await expect(page.getByRole('switch', { name: 'プロフィールに表示する' })).toBeDisabled();
});
