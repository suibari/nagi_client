import { expect, test, type Page } from '@playwright/test';

const origin = 'https://nagi.suibari.com';
const trackerUrl = 'https://cloud.umami.is/script.js';

type AuthPath = 'existing_account' | 'create_account';
type TrackEvent = {
	name: string;
	url: string;
	data: { cta_page_type: string; auth_path?: AuthPath; hosting_provider?: 'nagi' | 'bluesky' };
};
type AnalyticsWindow = Window & {
	signupEvents: TrackEvent[];
	authorizationInputs: string[];
	authorizationScopes: string[];
	authorizationPrompts: (string | undefined)[];
};

function events(page: Page, name: string) {
	return page.evaluate((eventName) => {
		const { signupEvents } = window as unknown as AnalyticsWindow;
		return signupEvents.filter(({ name }) => name === eventName);
	}, name);
}

async function openTop(page: Page) {
	await page.goto(origin);
	await expect(page.locator('html')).not.toHaveAttribute('data-oauth-pending', '');
}
const landingCta = (page: Page) => page.locator('.landing-hero a[href="/login"]');

async function openLoginFromTop(page: Page) {
	await openTop(page);
	await landingCta(page).click();
	await expect(page).toHaveURL(origin + '/login');
}

const signupHost = (page: Page) => page.getByRole('button', { name: 'Bluesky', exact: true });

async function openSignupHosts(page: Page) {
	await page.getByRole('button', { name: 'アカウント作成', exact: true }).click();
}

async function selectSignupHost(page: Page) {
	const button = signupHost(page);
	await button.click();
	await expect(button).toBeEnabled();
}

async function startSignup(page: Page) {
	await openSignupHosts(page);
	await selectSignupHost(page);
}

test.beforeEach(async ({ context, baseURL }) => {
	await context.routeWebSocket('**/*', (socket) => socket.close());
	await context.route('**/*', async (route) => {
		const url = new URL(route.request().url());
		if (url.href === trackerUrl) return route.fulfill({ contentType: 'text/javascript', body: '' });
		if (url.origin === 'https://pds.example') {
			const headers = { 'access-control-allow-origin': origin };
			if (url.pathname.endsWith('putRecord')) {
				return route.fulfill({
					headers,
					json: {
						uri: 'at://did:plc:signup-analytics/com.suibari.nagi.profile/self',
						cid: 'bafyreif2pall7dybz7vecqka3zo24irdwabwdi4wc55jznaq75q7ea34vm',
					},
				});
			}
			return route.fulfill({
				status: 400,
				headers,
				json: { error: 'RecordNotFound' },
			});
		}
		if (url.origin !== origin) return route.abort();
		if (url.pathname.startsWith('/xrpc/')) {
			return route.fulfill({ json: { items: [], hasMore: false } });
		}
		if (/\/@atproto_oauth-client-browser\.js$/.test(url.pathname)) {
			return route.fulfill({
				contentType: 'text/javascript',
				body: `
					export class OAuthResponseError extends Error {}
					export class TokenRefreshError extends Error {}
					export class TokenRevokedError extends Error {}
					export class FetchRequestError extends Error {}
					export class BrowserOAuthClient {
						async init() {
							const key = 'test-signup-state';
							const state = sessionStorage.getItem(key);
							if (location.pathname !== '/oauth/callback' || !state) return;
							sessionStorage.removeItem(key);
							return {
								state,
								session: {
									did: 'did:plc:signup-analytics',
									fetchHandler: (path, init) => fetch(new URL(path, 'https://pds.example'), init),
								},
							};
						}
						async authorize(input, options) {
							authorizationInputs.push(input);
							authorizationScopes.push(options.scope);
							authorizationPrompts.push(options.prompt);
							if (!['https://bsky.social', 'https://pds.nagi.nexus', 'alice.example'].includes(input)) {
								throw new Error('handle resolution failed');
							}
							return new URL('https://bsky.social/oauth');
						}
						async signIn(input, options) {
							await this.authorize(input, options);
							if (sessionStorage.getItem('test-signup-callback')) {
								sessionStorage.setItem('test-signup-state', options.state);
								sessionStorage.setItem('test-login-events', JSON.stringify(signupEvents));
								location.assign('/oauth/callback?code=test-secret');
								return new Promise(() => {});
							}
							throw new Error('redirect cancelled for the test');
						}
					}
				`,
			});
		}
		const response = await route.fetch({ url: new URL(url.pathname + url.search, baseURL).href });
		await route.fulfill({ response });
	});
	await context.addInitScript(
		({ src, origin }) => {
			if (location.origin !== origin) return;
			if (!localStorage.getItem('nagi-locale')) localStorage.setItem('nagi-locale', 'ja');
			const app = window as unknown as AnalyticsWindow;
			app.signupEvents = [];
			app.authorizationInputs = [];
			app.authorizationScopes = [];
			app.authorizationPrompts = [];
			Object.defineProperty(navigator, 'doNotTrack', { value: '0', configurable: true });
			Object.defineProperty(window, 'umami', {
				value: {
					track: (build: (defaults: object) => TrackEvent) => {
						if (typeof build === 'function') app.signupEvents.push(build({ website: 'test' }));
					},
				},
			});
			document.addEventListener('DOMContentLoaded', () => {
				const script = document.createElement('script');
				script.src = src;
				script.dataset.websiteId = 'test';
				document.head.append(script);
			});
		},
		{ src: trackerUrl, origin },
	);
});

test('shows both account paths above the mobile navigation in Japanese and English', async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 568 });
	const card = page.locator('.login-card');
	const login = card.locator('button.btn-primary');
	const signup = card.locator('button.signup-create');
	const nav = page.locator('.mobile-nav');

	async function expectInitialActions() {
		await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
		await expect(login).toBeInViewport({ ratio: 1 });
		await expect(signup).toBeInViewport({ ratio: 1 });
		const signupBounds = await signup.boundingBox();
		const navBounds = await nav.boundingBox();
		expect(signupBounds!.y + signupBounds!.height).toBeLessThanOrEqual(navBounds!.y);
	}

	await openLoginFromTop(page);
	await expect(card.getByRole('heading', { name: 'アカウントをお持ちの方' })).toBeVisible();
	await expect(card.getByRole('textbox', { name: 'ハンドル' })).toHaveAccessibleDescription(
		'Bluesky（name.bsky.social）でもNagi（name.nagi.nexus）でもログインできます。',
	);
	await expect(card.getByRole('heading', { name: 'アカウントを持っていない方' })).toBeVisible();
	await expect(signup).toHaveAccessibleName('アカウント作成');
	await expect(signupHost(page)).toHaveCount(0);
	await expectInitialActions();
	const handle = card.getByRole('textbox', { name: 'ハンドル' });
	const optIn = card.getByRole('switch', { name: 'Blueskyと連携する' });
	await optIn.click();
	await handle.fill('alice.example');
	await handle.press('Tab');
	await openSignupHosts(page);
	await expect(card.getByRole('heading', { name: 'アカウントの登録先を選ぶ' })).toBeFocused();
	await expect(card.getByText(/公開投稿などのデータを保管する場所/)).toBeVisible();
	await expect(signupHost(page)).toHaveAccessibleDescription(
		'登録と認可が終わるとNagiに戻ります。',
	);
	await expect(login).toBeVisible();
	await card.getByRole('button', { name: '戻る', exact: true }).click();
	await expect(signup).toBeFocused();
	await expect(handle).toHaveValue('alice.example');
	await expect(optIn).toBeChecked();
	await expect(signupHost(page)).toHaveCount(0);

	await page.goto(origin + '/login#signup');
	await page.reload();
	await expectInitialActions();

	await page.evaluate(() => localStorage.setItem('nagi-locale', 'en'));
	await page.goto(origin + '/login');
	await expect(card.getByRole('heading', { name: 'Already have an account?' })).toBeVisible();
	await expect(card.getByRole('textbox', { name: 'Handle' })).toHaveAccessibleDescription(
		'Log in with Bluesky (name.bsky.social) or Nagi (name.nagi.nexus).',
	);
	await expect(card.getByRole('heading', { name: "Don't have an account?" })).toBeVisible();
	await expect(signup).toHaveAccessibleName('Create an account');
	await expect(signupHost(page)).toHaveCount(0);
	await expectInitialActions();
	await signup.click();
	await expect(
		card.getByRole('heading', { name: 'Choose where to create your account' }),
	).toBeFocused();
	await expect(card.getByText(/where to store the account.*public posts/)).toBeVisible();
	await expect(signupHost(page)).toHaveAccessibleDescription(
		'After signing up and authorizing access, you’ll return to Nagi.',
	);
	await card.getByRole('button', { name: 'Back', exact: true }).click();
	await expect(signup).toBeFocused();
});

test('uses the shared Bluesky opt-in for both account paths and can retry authorization', async ({
	page,
}) => {
	await openLoginFromTop(page);
	const card = page.locator('.login-card');
	const handle = card.getByRole('textbox', { name: 'ハンドル' });
	const login = card.getByRole('button', { name: 'ログイン', exact: true });
	const optIn = card.getByRole('switch', { name: 'Blueskyと連携する' });
	// AUTH-20: サーバーに届いたが始められない失敗は、ハンドルの確認を促す。
	const error = card.getByText(
		'ログインを始められませんでした。ハンドルを確認して、もう一度お試しください。',
	);

	await expect(card.locator('a[href="/terms"]')).toBeVisible();
	await expect(card.locator('a[href="/privacy"]')).toBeVisible();
	await expect(login).toBeDisabled();
	await optIn.click();
	await expect(optIn).toBeChecked();
	await handle.fill('@Alice.Example');
	await handle.press('Enter');
	await expect(error).toBeVisible();
	await expect(login).toBeEnabled();

	await startSignup(page);
	await expect(card.getByRole('alert')).toHaveText(
		'登録を始められませんでした。もう一度お試しください。',
	);
	const { inputs, scopes } = await page.evaluate(() => {
		const { authorizationInputs, authorizationScopes } = window as unknown as AnalyticsWindow;
		return { inputs: authorizationInputs, scopes: authorizationScopes };
	});
	expect(inputs).toEqual(['alice.example', 'https://bsky.social']);
	expect(scopes[0].split(' ')).toContain('repo:app.bsky.feed.post?action=create&action=delete');
	expect(scopes[1]).toBe(scopes[0]);
});

test('counts a page once across multiple CTAs, re-scrolling and hash changes', async ({ page }) => {
	await openTop(page);
	await expect
		.poll(() => events(page, 'signup_cta_impression'))
		.toMatchObject([{ url: '/', data: { cta_page_type: 'home' } }]);
	const finale = page.locator('.about-final a[href="/login"]');
	await finale.scrollIntoViewIfNeeded();
	await expect(finale).toBeInViewport();
	await landingCta(page).scrollIntoViewIfNeeded();
	await page.evaluate(() => (location.hash = 'top'));
	await expect(page).toHaveURL(/#top$/);
	expect(await events(page, 'signup_cta_impression')).toHaveLength(1);
});

test('counts the always-visible mobile header entry and keeps one impression per page', async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 550 });
	const rkey = 'signup-analytics';
	const news = {
		uri: `at://did:plc:newsbot/com.suibari.nagi.news/${rkey}`,
		cid: 'news-cid',
		articleId: rkey,
		url: 'https://example.com/news',
		title: 'Article before signup',
		botComment: 'Long article. '.repeat(140),
		lang: 'ja',
		createdAt: '2026-11-26T00:00:00Z',
		indexedAt: '2026-11-26T00:00:00Z',
		reactions: [],
	};
	await page.route('**/xrpc/com.suibari.nagi.getNewsItem?*', (route) =>
		route.fulfill({ json: { news } }),
	);
	await page.goto(origin + '/news/' + rkey);
	const header = page
		.locator('.mobile-top')
		.getByRole('link', { name: 'ログイン / Nagiをはじめる' });
	const cta = page.locator('.hero-join');
	await expect(header).toBeInViewport();
	await expect(cta).toBeVisible();
	await expect(cta).not.toBeInViewport();
	await expect
		.poll(() => events(page, 'signup_cta_impression'))
		.toMatchObject([{ url: '/news/[rkey]', data: { cta_page_type: 'news_detail' } }]);
	await cta.scrollIntoViewIfNeeded();
	await expect(cta).toBeInViewport();
	expect(await events(page, 'signup_cta_impression')).toHaveLength(1);
	await cta.click();
	await startSignup(page);
	expect(await events(page, 'signup_cta_click')).toMatchObject([
		{ url: '/news/[rkey]', data: { cta_page_type: 'news_detail' } },
	]);
	expect((await events(page, 'signup_cta_click'))[0].data).toEqual({
		cta_page_type: 'news_detail',
	});
	expect(await events(page, 'signup_oauth_start')).toMatchObject([
		{ url: '/login', data: { cta_page_type: 'news_detail' } },
	]);
});

test('tracks a click on the mobile header entry and hides it on desktop', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 568 });
	await page.goto(origin + '/feed');
	const header = page
		.locator('.mobile-top')
		.getByRole('link', { name: 'ログイン / Nagiをはじめる' });
	await expect(header).toBeInViewport();
	await header.click();
	await expect(page).toHaveURL(origin + '/login');
	expect(await events(page, 'signup_cta_click')).toMatchObject([
		{ url: '/feed', data: { cta_page_type: 'feed' } },
	]);
	await startSignup(page);
	expect(await events(page, 'signup_oauth_start')).toMatchObject([
		{ url: '/login', data: { cta_page_type: 'feed' } },
	]);

	await page.setViewportSize({ width: 1280, height: 900 });
	await page.goto(origin + '/feed');
	await expect(page.locator('.mobile-top')).toBeHidden();
});

test('tracks opening and selecting a registration host as separate steps', async ({ page }) => {
	await openLoginFromTop(page);
	await openSignupHosts(page);
	await expect(signupHost(page)).toBeVisible();
	await expect(page).toHaveURL(origin + '/login');
	const home = { cta_page_type: 'home', auth_path: 'create_account' };
	const unattributed = { ...home, cta_page_type: 'unattributed' };
	const bluesky = { hosting_provider: 'bluesky' };
	expect((await events(page, 'signup_create_account_click')).map(({ data }) => data)).toEqual([
		home,
	]);
	expect(await events(page, 'signup_hosting_provider_select')).toHaveLength(0);
	expect(await events(page, 'signup_auth_submit')).toHaveLength(0);
	expect(await events(page, 'signup_oauth_start')).toHaveLength(0);
	await page.getByRole('button', { name: '戻る', exact: true }).click();
	await expect(signupHost(page)).toHaveCount(0);
	expect((await events(page, 'signup_create_account_click')).map(({ data }) => data)).toEqual([
		home,
	]);
	expect(await events(page, 'signup_hosting_provider_select')).toHaveLength(0);
	expect(await events(page, 'signup_auth_submit')).toHaveLength(0);
	expect(
		await page.evaluate(() => (window as unknown as AnalyticsWindow).authorizationInputs),
	).toEqual([]);

	await startSignup(page);
	await selectSignupHost(page);
	expect((await events(page, 'signup_create_account_click')).map(({ data }) => data)).toEqual([
		home,
		home,
	]);
	expect((await events(page, 'signup_hosting_provider_select')).map(({ data }) => data)).toEqual([
		{ ...home, ...bluesky },
		{ ...unattributed, ...bluesky },
	]);
	expect((await events(page, 'signup_auth_submit')).map(({ data }) => data)).toEqual([
		home,
		unattributed,
	]);
	expect((await events(page, 'signup_oauth_start')).map(({ data }) => data)).toEqual([
		home,
		unattributed,
	]);
});

const nagiServer = 'https://pds.nagi.nexus/xrpc/com.atproto.server.describeServer';

async function answerNagiServer(page: Page, inviteCodeRequired: boolean) {
	await page.route(nagiServer, (route) =>
		route.fulfill({
			headers: { 'access-control-allow-origin': '*' },
			json: { did: 'did:web:pds.nagi.nexus', availableUserDomains: [], inviteCodeRequired },
		}),
	);
}

test('offers the Nagi server first while it accepts registrations (AUTH-07)', async ({ page }) => {
	await answerNagiServer(page, false);
	await page.setViewportSize({ width: 320, height: 568 });
	await openLoginFromTop(page);
	const card = page.locator('.login-card');
	await openSignupHosts(page);
	const hosts = card.locator('.signup-provider');
	await expect(hosts).toHaveText([/Nagi\s+おすすめ/, /Bluesky/]);
	await expect(hosts.first()).toHaveAccessibleDescription(/Nagiが運営するサーバーに登録します。/);
	await expect(hosts.first()).not.toHaveAccessibleDescription(/リスト投稿/);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

	await hosts.first().click();
	await expect(card.getByRole('alert')).toBeVisible();
	await expect(hosts.nth(1)).toBeEnabled();
	await hosts.nth(1).click();
	await expect(card.getByRole('alert')).toBeVisible();
	const { inputs, prompts } = await page.evaluate(() => {
		const app = window as unknown as AnalyticsWindow;
		return { inputs: app.authorizationInputs, prompts: app.authorizationPrompts };
	});
	expect(inputs).toEqual(['https://pds.nagi.nexus', 'https://bsky.social']);
	expect(prompts).toEqual(['create', undefined]);
	expect(
		(await events(page, 'signup_hosting_provider_select')).map(({ data }) => data.hosting_provider),
	).toEqual(['nagi', 'bluesky']);

	await page.evaluate(() => localStorage.setItem('nagi-locale', 'en'));
	await page.goto(origin + '/login');
	await card.locator('button.signup-create').click();
	await expect(hosts.first()).toHaveText(/Nagi\s+Recommended/);
	await expect(hosts.first()).toHaveAccessibleDescription(
		/Creates your account on a server run by Nagi\./,
	);
	await expect(hosts.first()).not.toHaveAccessibleDescription(/List posts/);
});

for (const state of ['invite only', 'unreachable', 'slow'] as const) {
	test(`offers only Bluesky while the Nagi server is ${state} (AUTH-07)`, async ({ page }) => {
		if (state === 'invite only') await answerNagiServer(page, true);
		if (state === 'slow') await page.route(nagiServer, () => new Promise(() => {}));
		await page.goto(origin + '/login');
		await openSignupHosts(page);
		await expect(page.locator('.login-card .signup-provider')).toHaveText([/Bluesky/]);
	});
}

test('uses the click source once and drops it after handle resolution fails', async ({ page }) => {
	await openLoginFromTop(page);
	const handle = page.getByRole('textbox');
	await handle.fill('unknown.example');
	await handle.press('Enter');
	await expect
		.poll(() => events(page, 'signup_auth_submit'))
		.toMatchObject([
			{ url: '/login', data: { cta_page_type: 'home', auth_path: 'existing_account' } },
		]);
	await expect(page.locator('.login-card .error')).toBeVisible();
	expect(await events(page, 'signup_oauth_start')).toHaveLength(0);
	await startSignup(page);
	expect(await events(page, 'signup_oauth_start')).toMatchObject([
		{ url: '/login', data: { cta_page_type: 'unattributed', auth_path: 'create_account' } },
	]);
});

for (const route of ['direct', 'reload', 'history', 'new tab', 'normal login'] as const) {
	test(`does not reuse a CTA source after ${route}`, async ({ page }) => {
		let login = page;
		if (route === 'direct') {
			await login.goto(origin + '/login');
		} else if (route === 'new tab') {
			await openLoginFromTop(page);
			login = await page.context().newPage();
			await login.goto(origin + '/login');
		} else {
			await openLoginFromTop(page);
			if (route === 'reload') await page.reload();
			if (route === 'history') {
				await page.getByRole('link', { name: 'プライバシーポリシー', exact: true }).last().click();
				await expect(page).toHaveURL(origin + '/privacy');
				await page.goBack();
				await expect(page).toHaveURL(origin + '/login');
			}
			if (route === 'normal login') {
				await page.getByRole('textbox').fill('alice.example');
				await page.getByRole('button', { name: 'ログイン', exact: true }).click();
				await expect
					.poll(() =>
						page.evaluate(() => (window as unknown as AnalyticsWindow).authorizationInputs),
					)
					.toEqual(['alice.example']);
				expect(await events(page, 'signup_oauth_start')).toMatchObject([
					{ url: '/login', data: { cta_page_type: 'home', auth_path: 'existing_account' } },
				]);
			}
		}
		await expect(login.locator('html')).not.toHaveAttribute('data-oauth-pending', '');
		await startSignup(login);
		expect((await events(login, 'signup_oauth_start')).slice(-1)).toMatchObject([
			{ url: '/login', data: { cta_page_type: 'unattributed' } },
		]);
	});
}

async function beginAuth(page: Page, authPath: AuthPath) {
	await page.evaluate(() => sessionStorage.setItem('test-signup-callback', '1'));
	if (authPath === 'existing_account') {
		await page.getByRole('textbox').fill('alice.example');
		await page.getByRole('button', { name: 'ログイン', exact: true }).click();
	} else {
		await openSignupHosts(page);
		await signupHost(page).click();
	}
}

for (const authPath of ['create_account', 'existing_account'] as const) {
	test(`carries the same path and page type through first profile save via ${authPath}`, async ({
		page,
	}) => {
		await openLoginFromTop(page);
		const write = page.waitForRequest('https://pds.example/xrpc/com.atproto.repo.putRecord');
		await beginAuth(page, authPath);
		expect((await write).postDataJSON()).toMatchObject({
			collection: 'com.suibari.nagi.profile',
			rkey: 'self',
			swapRecord: null,
		});
		await expect
			.poll(() => events(page, 'signup_complete'))
			.toEqual([
				{
					website: 'test',
					name: 'signup_complete',
					url: '/oauth/callback',
					referrer: '',
					data: { cta_page_type: 'home', auth_path: authPath },
				},
			]);
		const loginEvents: TrackEvent[] = await page.evaluate(() =>
			JSON.parse(sessionStorage.getItem('test-login-events')!),
		);
		expect(
			loginEvents.filter(
				({ name }) => name === 'signup_auth_submit' || name === 'signup_oauth_start',
			),
		).toMatchObject([
			{
				name: 'signup_auth_submit',
				url: '/login',
				data: { cta_page_type: 'home', auth_path: authPath },
			},
			{
				name: 'signup_oauth_start',
				url: '/login',
				data: { cta_page_type: 'home', auth_path: authPath },
			},
		]);
		expect(await events(page, 'signup_oauth_success')).toMatchObject([
			{ url: '/oauth/callback', data: { cta_page_type: 'home', auth_path: authPath } },
		]);
		await page.goto(origin + '/oauth/callback?code=test-secret');
		await expect(page.locator('html')).not.toHaveAttribute('data-oauth-pending', '');
		expect(await events(page, 'signup_complete')).toHaveLength(0);
		expect(await events(page, 'signup_oauth_success')).toHaveLength(0);
	});
}

for (const outcome of ['existing', 'failed', 'concurrent'] as const) {
	test(`counts OAuth success without registration completion for a ${outcome} profile save`, async ({
		page,
	}) => {
		const profileRecord = {
			uri: 'at://did:plc:signup-analytics/com.suibari.nagi.profile/self',
			cid: 'bafyreif2pall7dybz7vecqka3zo24irdwabwdi4wc55jznaq75q7ea34vm',
			value: { $type: 'com.suibari.nagi.profile', displayName: 'Existing profile' },
		};
		const headers = { 'access-control-allow-origin': origin };
		let writes = 0;
		await page.route('https://pds.example/xrpc/com.atproto.repo.getRecord?*', (route) => {
			const collection = new URL(route.request().url()).searchParams.get('collection');
			if (collection !== 'com.suibari.nagi.profile') return route.fallback();
			const exists = outcome === 'existing' || (outcome === 'concurrent' && writes > 0);
			return exists
				? route.fulfill({ headers, json: profileRecord })
				: route.fulfill({ status: 400, headers, json: { error: 'RecordNotFound' } });
		});
		await page.route('https://pds.example/xrpc/com.atproto.repo.putRecord', (route) => {
			writes += 1;
			return route.fulfill({
				status: 400,
				headers,
				json: { error: outcome === 'concurrent' ? 'InvalidSwap' : 'InvalidRequest' },
			});
		});
		await openLoginFromTop(page);
		const profileCheck = page.waitForResponse((response) => {
			const url = new URL(response.url());
			return (
				url.hostname === 'pds.example' &&
				url.pathname.endsWith('getRecord') &&
				url.searchParams.get('collection') === 'com.suibari.nagi.profile' &&
				(outcome === 'existing' || writes > 0)
			);
		});
		await beginAuth(page, 'existing_account');
		await profileCheck;
		await expect(page).toHaveURL(origin + '/');
		expect(await events(page, 'signup_oauth_success')).toMatchObject([
			{ url: '/oauth/callback', data: { cta_page_type: 'home', auth_path: 'existing_account' } },
		]);
		expect(await events(page, 'signup_complete')).toHaveLength(0);
		expect(writes).toBe(outcome === 'existing' ? 0 : 1);
	});
}
