import { expect, test, type Page } from '@playwright/test';

const origin = 'https://nagi.suibari.com';
const trackerUrl = 'https://cloud.umami.is/script.js';

type AuthPath = 'existing_account' | 'create_account';
type TrackEvent = {
	name: string;
	url: string;
	data: { cta_page_type: string; auth_path?: AuthPath };
};
type AnalyticsWindow = Window & { signupEvents: TrackEvent[]; authorizationInputs: string[] };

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

async function startSignup(page: Page) {
	const button = page.getByRole('button', { name: 'アカウントを作ってはじめる' });
	await button.click();
	await expect(button).toBeEnabled();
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
						async authorize(input) {
							authorizationInputs.push(input);
							if (input !== 'https://bsky.social' && input !== 'alice.example') {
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
			localStorage.setItem('nagi-locale', 'ja');
			const app = window as unknown as AnalyticsWindow;
			app.signupEvents = [];
			app.authorizationInputs = [];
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

test('waits for an offscreen article CTA, with the sidebar hidden on mobile', async ({ page }) => {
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
	const cta = page.locator('.hero-join');
	await expect(cta).toBeVisible();
	await expect(cta).not.toBeInViewport();
	expect(await events(page, 'signup_cta_impression')).toHaveLength(0);
	await cta.scrollIntoViewIfNeeded();
	await expect
		.poll(() => events(page, 'signup_cta_impression'))
		.toMatchObject([{ url: '/news/[rkey]', data: { cta_page_type: 'news_detail' } }]);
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
		await page.getByRole('button', { name: 'アカウントを作ってはじめる' }).click();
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
