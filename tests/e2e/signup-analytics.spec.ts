import { expect, test, type Page } from '@playwright/test';

const origin = 'https://nagi.suibari.com';
const trackerUrl = 'https://cloud.umami.is/script.js';

type TrackEvent = { name: string; url: string; data: { cta_page_type: string } };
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
							if (input !== 'https://bsky.social') throw new Error('login failed');
							return new URL('https://bsky.social/oauth');
						}
						async signIn(input, options) {
							await this.authorize(input, options);
							if (sessionStorage.getItem('test-signup-callback')) {
								sessionStorage.setItem('test-signup-state', options.state);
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
	expect(await events(page, 'signup_oauth_start')).toMatchObject([
		{ url: '/login', data: { cta_page_type: 'news_detail' } },
	]);
});

test('uses the click source once and drops it after OAuth fails', async ({ page }) => {
	await openLoginFromTop(page);
	await startSignup(page);
	await startSignup(page);
	expect(await events(page, 'signup_oauth_start')).toMatchObject([
		{ url: '/login', data: { cta_page_type: 'home' } },
		{ url: '/login', data: { cta_page_type: 'unattributed' } },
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
				expect(await events(page, 'signup_oauth_start')).toHaveLength(0);
			}
		}
		await expect(login.locator('html')).not.toHaveAttribute('data-oauth-pending', '');
		await startSignup(login);
		expect(await events(login, 'signup_oauth_start')).toMatchObject([
			{ url: '/login', data: { cta_page_type: 'unattributed' } },
		]);
	});
}

test('reports the same page type on callback after the first PDS save, once', async ({ page }) => {
	await openLoginFromTop(page);
	await page.evaluate(() => sessionStorage.setItem('test-signup-callback', '1'));
	const write = page.waitForRequest('https://pds.example/xrpc/com.atproto.repo.putRecord');
	await page.getByRole('button', { name: 'アカウントを作ってはじめる' }).click();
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
				data: { cta_page_type: 'home' },
			},
		]);
	await page.goto(origin + '/oauth/callback?code=test-secret');
	await expect(page.locator('html')).not.toHaveAttribute('data-oauth-pending', '');
	expect(await events(page, 'signup_complete')).toHaveLength(0);
});
