import { expect, test, type Page } from '@playwright/test';

// 使っているアプリの自動表示（PROFILE-13〜16）。

const OWNER = 'did:plc:profile-apps-owner';
const VIEWER = 'did:plc:profile-apps-viewer';
const DIARY = `at://${OWNER}/com.suibari.trilinesat.diary/3diary`;
const now = new Date(Date.now() - 2 * 60 * 60_000).toISOString();

const ja = (ja: string, en: string) => ({ ja, en });
const summary = (id: string, name: unknown, look?: string) => ({
	id,
	name,
	url: `https://${id}.suibari.com`,
	icon: `/api/app-icon/${id}`,
	...(look ? { look } : {}),
});
const BOX = 'https://meyasuat.suibari.com/u/owner.example';
const POSITIONS = ['捕', '一', '二', '三', '遊', '左', '中', '右', '指'];
const CODES = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
const APPS = [
	{
		...summary('trilinesat', ja('3行日記', '3 Lines diary'), 'paper'),
		usedAt: now,
		content: {
			href: `https://trilinesat.suibari.com/entry/${OWNER}/3diary`,
			diaryUri: DIARY,
			items: ['朝の散歩が気持ちよかった', 'パンがおいしかった', '早く眠れた'].map(
				(text, index) => ({
					label: String(index + 1),
					text,
				}),
			),
		},
	},
	{
		...summary('meyasuat', ja('めやすあっと', 'MeyasuAt'), 'letter'),
		usedAt: now,
		content: {
			href: `${BOX}/m/01234567-89ab-cdef-0123-456789abcdef`,
			lead: { label: ja('質問', 'Question'), text: '好きな飲み物は何ですか？' },
			body: { label: ja('回答', 'Answer'), text: 'ほうじ茶です。' },
			link: { text: ja('質問箱を開く', 'Open question box'), url: BOX },
		},
	},
	{
		...summary('attrpg', ja('あっとTRPG', 'AtTRPG'), 'quest'),
		usedAt: now,
		content: {
			href: `https://attrpg.suibari.com/c/${OWNER}/3char`,
			avatar: { name: '凪野ソラ' },
			title: '凪野ソラ',
			note: ja('探偵', 'Detective'),
			caption: ja('最近の冒険：生還「霧の灯台」', 'Latest adventure: Survived'),
		},
	},
	{
		...summary('nowplayingat', ja('なうぷれあっと', 'NowPlayingAt'), 'record'),
		usedAt: now,
		content: {
			href: `https://nowplayingat.suibari.com/profile/${OWNER}`,
			title: '夜明けの水平線',
			note: 'なぎさ楽団',
		},
	},
	{
		...summary('ankiat', 'AnkiAt', 'cards'),
		usedAt: now,
		content: {
			items: [
				{
					text: '星座の名前',
					note: ja('48枚', '48 cards'),
					href: `https://ankiat.suibari.com/deck/${OWNER}/3deck`,
				},
				{ text: '危ないリンク', note: ja('3枚', '3 cards'), href: 'javascript:alert(1)' },
			],
		},
	},
	{
		...summary('dasenat', ja('だせんあっと', 'DasenAt'), 'scoreboard'),
		usedAt: now,
		content: {
			href: `https://dasenat.suibari.com/team/${OWNER}`,
			title: 'なぎさベアーズ',
			layout: 'grid',
			items: [...POSITIONS, '投'].map((position, index) => ({
				label:
					index === 9
						? ja('投', 'P')
						: ja(`${index + 1} ${position}`, `${index + 1} ${CODES[index]}`),
				text: [
					'みなと',
					'こはる',
					ja('名前非表示', 'Name hidden'),
					'あおい',
					'ひなた',
					'いつき',
					'すず',
					'つむぎ',
					'かえで',
					'なつめ',
				][index],
			})),
		},
	},
	{ ...summary('atsumeat', ja('あつめあっと', 'AtsumeAt'), 'stickers'), usedAt: now },
];

/** ほかの開発元のアプリ（PROFILE-17・18）。公式サイトの無いものは url を持たない。 */
const BLOG = {
	id: 'standard-blog',
	name: ja('外部のブログ', 'External blog'),
	icon: '/api/app-icon/standard-blog',
	usedAt: now,
	content: {
		items: [
			{
				text: '海辺の町で過ごした一週間',
				detail: 'blog.example',
				href: 'https://blog.example/notes/seaside',
				image: { url: '/api/blob/owner/cover', alt: '' },
			},
		],
	},
};
const TANGLED = {
	...summary('tangled', 'Tangled'),
	url: 'https://tangled.org',
	usedAt: now,
	content: {
		items: [
			{
				text: 'tide-clock',
				detail: '潮の満ち引きを表示する時計です。',
				href: `https://tangled.org/${OWNER}/tide-clock`,
			},
			{ text: 'dotfiles', href: `https://tangled.org/${OWNER}/dotfiles` },
		],
	},
};
type Choice = {
	id: string;
	name: unknown;
	description: unknown;
	shown: boolean;
	optional?: boolean;
};
const candidate = (
	{
		usedAt: _usedAt,
		content: _content,
		...app
	}: { usedAt: string; content?: unknown; id: string; name: unknown },
	description: unknown,
): Choice => ({ ...app, description, shown: false, optional: true });
const CANDIDATES: Choice[] = [
	candidate(
		BLOG,
		ja(
			'Nagi以外で公開した最新の記事の題・日付・表紙',
			'Title, date and cover of your latest article published outside Nagi',
		),
	),
	candidate(
		TANGLED,
		ja(
			'最近作った公開リポジトリの名前と説明',
			'Names and descriptions of public repositories you created recently',
		),
	),
];

type Options = {
	choices?: Choice[];
	apps?: unknown[];
	used?: unknown[];
	contentStatus?: number;
	saveStatus?: number;
};

async function mock(page: Page, options: Options = {}) {
	const { apps = APPS.slice(0, 3) } = options;
	// getProfile は中身を載せない。
	const used = (options.used ?? apps).map((view) => {
		const { id, name, url, icon, look } = view as (typeof APPS)[number];
		return { id, name, url, icon, look };
	});
	const state = {
		shown: true as boolean | undefined,
		saves: [] as unknown[],
		contentCalls: 0,
		choices: structuredClone(options.choices),
	};
	await page.route('**/api/app-icon/**', (route) =>
		route.fulfill({ path: 'static/trilinesat-favicon.png' }),
	);
	await page.route('**/xrpc/**', (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop();
		const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
		const visible = state.shown !== false;
		// 止めたアプリと、選んでいない候補はプロフィールに出ない。
		const chosen = <T>(views: T[]) =>
			views.filter((view) => {
				const found = state.choices?.find(({ id }) => id === (view as { id: string }).id);
				return !found || found.shown;
			});
		const usedNow = chosen(used);
		if (method === 'com.suibari.nagi.getProfile')
			return json({
				profile: {
					did: OWNER,
					handle: 'owner.example',
					displayName: 'そら',
					tagline: '静かな夜が好きな人。',
					...(visible && usedNow.length ? { apps: usedNow } : {}),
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
				: json({ apps: visible ? chosen(apps) : [] });
		}
		if (method === 'com.suibari.nagi.getPreferences')
			return json({
				readPositions: [],
				emojiFavorites: [],
				feedTabs: [],
				...(state.shown === undefined ? {} : { showProfileApps: state.shown }),
				...(state.choices ? { profileAppChoices: state.choices } : {}),
			});
		if (method === 'com.suibari.nagi.putPreferences') {
			const input = route.request().postDataJSON();
			if (input.showProfileApps === undefined && !input.profileAppChoice) return json({});
			state.saves.push(input);
			if (options.saveStatus) return json({ error: 'internal' }, options.saveStatus);
			if (input.profileAppChoice) {
				const { id, shown } = input.profileAppChoice;
				state.choices!.find((app) => app.id === id)!.shown = shown;
				return json({});
			}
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

const signIn = async (page: Page, did: string) => {
	// 開発サーバーの定数が入る前にモジュールを読むと、参照エラーになる。
	await page.waitForFunction(() => '__SVELTEKIT_APP_VERSION__' in globalThis);
	await page.evaluate(async (did) => {
		const modulePath = '/src/lib/oauth/session.svelte.ts';
		const { session } = await import(/* @vite-ignore */ modulePath);
		session.set({
			did,
			fetchHandler: (url: string, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: '' }),
		});
	}, did);
};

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
		`${BOX}/m/01234567-89ab-cdef-0123-456789abcdef`,
	);
	await expect(app(page, 'meyasuat').getByRole('link', { name: '質問箱を開く' })).toHaveAttribute(
		'href',
		BOX,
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
	await mock(page, { used: [APPS[1]], contentStatus: 500 });
	await page.goto(`/profile/${OWNER}`);
	await expect(app(page, 'meyasuat')).toHaveText('めやすあっと');
});

test('5つ以上なら4つまで出し、その場で残りを開ける（PROFILE-13）', async ({ page }) => {
	const state = await mock(page, { apps: APPS });
	await page.goto(`/profile/${OWNER}`);
	const section = page.getByRole('region', { name: '使っているアプリ' });
	await expect(section.locator('[data-app]')).toHaveCount(4);
	await section.getByRole('button', { name: 'すべて表示' }).click();
	await expect(section.locator('[data-app]')).toHaveCount(7);
	await section.getByRole('button', { name: '表示を減らす' }).click();
	await expect(section.locator('[data-app]')).toHaveCount(4);
	expect(state.contentCalls).toBe(1);
});

test('知らないアプリも同じ部品で描き、httpsでないリンクは開かせない（API-27）', async ({
	page,
}) => {
	const future = {
		...APPS[4],
		...summary('future', 'あたらしいアプリ'),
	};
	await mock(page, { apps: [future, APPS[5], APPS[6]] });
	await page.goto(`/profile/${OWNER}`);
	await expect(app(page, 'future').getByRole('link', { name: /星座の名前/ })).toHaveAttribute(
		'href',
		`https://ankiat.suibari.com/deck/${OWNER}/3deck`,
	);
	await expect(app(page, 'future')).toContainText('48枚');
	await expect(app(page, 'future')).toContainText('危ないリンク');
	await expect(app(page, 'future').getByRole('link', { name: /危ないリンク/ })).toHaveCount(0);
	await expect(app(page, 'dasenat').getByRole('listitem')).toHaveCount(10);
	await expect(app(page, 'dasenat').getByRole('link', { name: /なぎさベアーズ/ })).toHaveAttribute(
		'href',
		`https://dasenat.suibari.com/team/${OWNER}`,
	);
	// 中身の無いアプリは、名前と使った時期だけ。
	await expect(app(page, 'atsumeat').getByRole('link')).toHaveCount(1);
});

test('ウィジェットを大きさ違いで並べ、雰囲気は look だけで決める（PROFILE-19・API-27）', async ({
	page,
}) => {
	const unknown = { ...summary('future', 'あたらしいアプリ', 'hologram'), usedAt: now };
	const [diary, , quest, record] = APPS;
	await mock(page, { apps: [diary, record, { ...quest, id: 'renamed' }, unknown] });
	await page.goto(`/profile/${OWNER}`);
	await expect(app(page, 'renamed')).toHaveAttribute('data-look', 'quest');
	await expect(app(page, 'future')).toHaveAttribute('data-look', 'plain');
	const box = async (id: string) => (await app(page, id).boundingBox())!;
	const [wide, left, right] = [
		await box('trilinesat'),
		await box('nowplayingat'),
		await box('renamed'),
	];
	expect(wide.width).toBeGreaterThan(left.width + right.width);
	expect(left.y).toBe(right.y);
	expect(left.x).toBeLessThan(right.x);
});

test('最後に再生した曲から、なうぷれあっとのプロフィールを開く（PROFILE-16）', async ({ page }) => {
	await mock(page, { apps: APPS.filter(({ id }) => id === 'nowplayingat') });
	await page.goto(`/profile/${OWNER}`);
	const song = app(page, 'nowplayingat').getByRole('link', { name: /夜明けの水平線/ });
	await expect(song).toContainText('なぎさ楽団');
	await expect(song).toHaveAttribute('href', `https://nowplayingat.suibari.com/profile/${OWNER}`);
});

test('曲のジャケットをレコードに貼り、読めなければ無地のジャケットに戻す（PROFILE-16）', async ({
	page,
}) => {
	const song = {
		...APPS[3],
		content: { title: '夜明けの水平線', note: 'なぎさ楽団', jacket: '/api/app-jacket/owner/song' },
	};
	await page.route('**/api/app-jacket/**', (route) =>
		route.fulfill({ path: 'static/trilinesat-favicon.png' }),
	);
	await mock(page, { apps: [song] });
	await page.goto(`/profile/${OWNER}`);
	const sleeve = app(page, 'nowplayingat').locator('.sleeve');
	const jacket = sleeve.locator('img');
	await expect(jacket).toHaveJSProperty('complete', true);
	await expect(jacket).toHaveAttribute('src', /\/api\/app-jacket\/owner\/song$/);
	await expect(jacket).toBeVisible();
	const size = (await sleeve.boundingBox())!;

	await page.route('**/api/app-jacket/**', (route) => route.fulfill({ status: 404 }));
	const failed = page.waitForResponse(/app-jacket/);
	await page.reload();
	await failed;
	await expect(jacket).toHaveCount(0);
	expect(await sleeve.boundingBox()).toMatchObject({ width: size.width, height: size.height });
	await expect(app(page, 'nowplayingat')).toContainText('夜明けの水平線');
});

test('判定が見直された後に開き直すと、使い始めたアプリと再生中の曲を出す（PROFILE-13・PROFILE-16）', async ({
	page,
}) => {
	const song = (title: string) => ({
		...summary('nowplayingat', ja('なうぷれあっと', 'NowPlayingAt'), 'record'),
		usedAt: new Date().toISOString(),
		content: {
			href: `https://nowplayingat.suibari.com/profile/${OWNER}`,
			title,
			note: 'なぎさ楽団',
		},
	});
	await mock(page, { apps: [] });
	await page.goto(`/profile/${OWNER}`);
	await expect(page.getByText('今日の投稿')).toBeVisible();
	await expect(app(page, 'nowplayingat')).toHaveCount(0);
	for (const title of ['流し始めた曲', '次の曲']) {
		await mock(page, { apps: [song(title)] });
		await page.reload();
		await expect(app(page, 'nowplayingat')).toContainText(title);
	}
});

test('スマホ幅で、どのウィジェットもはみ出さない（PROFILE-16・PROFILE-19）', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	const long = (text: string) => text.repeat(8);
	const apps = JSON.parse(
		JSON.stringify([...APPS, BLOG, TANGLED])
			.replace('みなと', long('とても長い表示名'))
			.replaceAll('凪野ソラ', long('長い名前'))
			.replace('夜明けの水平線', long('LongSongTitle'))
			.replace('星座の名前', long('long-deck-name')),
	);
	await mock(page, { apps });
	await page.goto(`/profile/${OWNER}`);
	await page.getByRole('button', { name: 'すべて表示' }).click();
	const widgets = page.locator('[data-app]');
	await expect(widgets).toHaveCount(9);
	expect(
		await widgets.evaluateAll((elements) =>
			elements
				.filter((element) =>
					[element, ...element.querySelectorAll('.content')].some(
						(target) => target.scrollWidth > target.clientWidth,
					),
				)
				.map((element) => element.getAttribute('data-app')),
		),
	).toEqual([]);
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
	).toBeLessThanOrEqual(0);
});

test('使っているアプリが無ければ見出しを出さず、中身も取りに行かない（PROFILE-13）', async ({
	page,
}) => {
	const state = await mock(page, { apps: [] });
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

test('ほかの開発元のアプリは、設定で選んだものだけを出す（PROFILE-17）', async ({ page }) => {
	const state = await mock(page, { apps: [APPS[1], BLOG, TANGLED], choices: CANDIDATES });
	await page.goto(`/profile/${OWNER}`);
	await expect(app(page, 'meyasuat')).toBeVisible();
	await expect(page.locator('[data-app]')).toHaveCount(1);
	await signIn(page, OWNER);
	await page.getByRole('link', { name: '表示の設定' }).click();

	await expect(page.getByRole('heading', { name: 'ほかの開発元のアプリ' })).toBeVisible();
	const blog = page.getByRole('switch', { name: '外部のブログ' });
	const tangled = page.getByRole('switch', { name: 'Tangled' });
	await expect(blog).toHaveAttribute('aria-checked', 'false');
	await expect(tangled).toHaveAccessibleDescription('最近作った公開リポジトリの名前と説明');
	await tangled.click();
	await expect(tangled).toHaveAttribute('aria-checked', 'true');
	await expect(blog).toHaveAttribute('aria-checked', 'false');
	await expect
		.poll(() => state.saves)
		.toEqual([{ profileAppChoice: { id: 'tangled', shown: true } }]);

	await page.goBack();
	await expect(app(page, 'tangled')).toBeVisible();
	await expect(app(page, 'tangled')).toContainText('潮の満ち引きを表示する時計です。');
	await expect(app(page, 'tangled').getByRole('link', { name: /tide-clock/ })).toHaveAttribute(
		'href',
		`https://tangled.org/${OWNER}/tide-clock`,
	);
	await expect(page.locator('[data-app]')).toHaveCount(2);
});

test('姉妹アプリを1つだけ止め、ほかは残す（PROFILE-15）', async ({ page }) => {
	const choices = APPS.slice(0, 3).map((view) => ({
		...candidate(view, ja(`${view.id}の説明`, `About ${view.id}`)),
		shown: true,
		optional: undefined,
	}));
	const state = await mock(page, { choices });
	await page.goto('/settings/profile');
	await signIn(page, OWNER);
	await expect(page.getByRole('heading', { name: 'アプリごとの表示' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'ほかの開発元のアプリ' })).toHaveCount(0);
	const box = page.getByRole('switch', { name: 'めやすあっと' });
	await expect(box).toHaveAttribute('aria-checked', 'true');
	await expect(box).toHaveAccessibleDescription('meyasuatの説明');
	await box.click();
	await expect(box).toHaveAttribute('aria-checked', 'false');
	await expect(page.getByRole('switch', { name: '3行日記' })).toHaveAttribute(
		'aria-checked',
		'true',
	);
	await expect
		.poll(() => state.saves)
		.toEqual([{ profileAppChoice: { id: 'meyasuat', shown: false } }]);

	await page.goto(`/profile/${OWNER}`);
	await expect(app(page, 'trilinesat')).toBeVisible();
	await expect(app(page, 'attrpg')).toBeVisible();
	await expect(app(page, 'meyasuat')).toHaveCount(0);
});

test('全体を止めている間は候補を出さず、戻すと前の選択で出す（PROFILE-17）', async ({ page }) => {
	const choices = structuredClone(CANDIDATES);
	choices[0].shown = true;
	await mock(page, { choices });
	await page.goto('/settings/profile');
	await signIn(page, OWNER);
	const all = page.getByRole('switch', { name: 'プロフィールに表示する' });
	const blog = page.getByRole('switch', { name: '外部のブログ' });
	await expect(blog).toHaveAttribute('aria-checked', 'true');
	await all.click();
	await expect(blog).toHaveCount(0);
	await all.click();
	await expect(blog).toHaveAttribute('aria-checked', 'true');
});

test('選択の保存に失敗したら、そのスイッチだけを戻す（PROFILE-17）', async ({ page }) => {
	await mock(page, { choices: CANDIDATES, saveStatus: 500 });
	await page.goto('/settings/profile');
	await signIn(page, OWNER);
	const tangled = page.getByRole('switch', { name: 'Tangled' });
	await tangled.click();
	await expect(page.getByRole('alert')).toHaveText(
		'保存できませんでした。もう一度お試しください。',
	);
	await expect(tangled).toHaveAttribute('aria-checked', 'false');
	await expect(page.getByRole('switch', { name: 'プロフィールに表示する' })).toHaveAttribute(
		'aria-checked',
		'true',
	);
});

test('候補が無いとき・AppViewが未対応のときは、候補の欄を出さない（PROFILE-17・API-28）', async ({
	page,
}) => {
	for (const choices of [[], undefined]) {
		await page.unrouteAll({ behavior: 'ignoreErrors' });
		await mock(page, { choices });
		await page.goto('/settings/profile');
		await signIn(page, OWNER);
		await expect(page.getByRole('switch', { name: 'プロフィールに表示する' })).toBeEnabled();
		await expect(page.getByText('ほかの開発元のアプリ')).toHaveCount(0);
		await expect(page.getByText('アプリごとの表示')).toHaveCount(0);
	}
});

test('外部のブログは、確認できた記事だけをリンクにする（PROFILE-18）', async ({ page }) => {
	const unverified = {
		...BLOG,
		id: 'standard-blog-unverified',
		content: { items: [{ text: '確認できない記事' }] },
	};
	await mock(page, { apps: [BLOG, unverified] });
	await page.goto(`/profile/${OWNER}`);
	const article = app(page, 'standard-blog').getByRole('link');
	// 見出しは公式サイトが無いのでリンクにならず、記事だけがリンクになる。
	await expect(article).toHaveCount(1);
	await expect(article).toHaveAttribute('href', 'https://blog.example/notes/seaside');
	await expect(article).toContainText('blog.example');
	await expect(app(page, 'standard-blog-unverified')).toContainText('確認できない記事');
	await expect(app(page, 'standard-blog-unverified').getByRole('link')).toHaveCount(0);
});
