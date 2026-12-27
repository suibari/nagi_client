import { expect, test, type BrowserContext, type Page } from '@playwright/test';

type Failure =
	'invalid-grant' | 'network' | 'revoke' | 'unavailable' | 'network-then-invalid-grant';
type Event = {
	name?: string;
	data?: Record<string, string | number | boolean | null>;
	url?: string;
};

declare global {
	interface Window {
		/** Vercel Web Analytics のキュー。外したので、何も入らないことを確かめる（SEO-08）。 */
		va?: (type: string, payload?: unknown) => void;
		oauthProbe: {
			events: Event[];
			vercel: Event[];
			order: string[];
			did: () => string | undefined;
			saved: () => Promise<boolean>;
			signOut: (reason?: 'manual' | 'data-deletion') => Promise<void>;
			refresh: () => Promise<unknown>;
			restore: () => Promise<void>;
			remove: () => Promise<void>;
			refreshes: () => number;
			relogin: () => Promise<unknown>;
		};
	}
}

const viewer = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz';
const probePath = '/__oauth_probe/profile/did:plc:private?code=secret#token';

async function openTab(
	context: BrowserContext,
	{
		seed = false,
		failure,
		withoutLocks = false,
	}: {
		seed?: boolean;
		failure?: Failure;
		withoutLocks?: boolean;
	} = {},
): Promise<Page> {
	const page = await context.newPage();
	if (withoutLocks) {
		await page.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
	}
	await page.route('**/__oauth_probe/**', (route) =>
		route.fulfill({
			contentType: 'text/html',
			// アプリのHTMLを通らないので、$app/environment が読む値をここで置く。
			body: "<!doctype html><title>OAuth test</title><script>Object.assign(globalThis, { __SVELTEKIT_APP_VERSION__: 'test', __SVELTEKIT_EXPERIMENTAL_EXPLICIT_ENVIRONMENT_VARIABLES__: false, __SVELTEKIT_DEV__: true, __SVELTEKIT_PATHS_BASE__: '', __SVELTEKIT_PATHS_ASSETS__: '', __SVELTEKIT_PATHS_RELATIVE__: true, __SVELTEKIT_APP_DIR__: '_app', __SVELTEKIT_EMBEDDED__: false, __SVELTEKIT_CLIENT_ROUTING__: true, __SVELTEKIT_HASH_ROUTING__: false, __SVELTEKIT_APP_VERSION_POLL_INTERVAL__: 0, __sveltekit_dev: { env: {} } }); globalThis.__SVELTEKIT_PAYLOAD__ = globalThis.__sveltekit_dev;</script>",
		}),
	);
	await page.route('**/src/lib/notifications/push.svelte.ts*', (route) =>
		route.fulfill({
			contentType: 'text/javascript',
			body: "export async function unsubscribeAccount() { window.oauthProbe.order.push('push'); throw Error('Push unavailable'); }",
		}),
	);
	await page.goto(probePath);
	await page.evaluate(
		async ({ viewer, seed, failure }) => {
			const clientModule = '/src/lib/oauth/client.ts';
			const sessionModule = '/src/lib/oauth/session.svelte.ts';
			const { getOAuthClient } = (await import(
				/* @vite-ignore */ clientModule
			)) as typeof import('../../src/lib/oauth/client');
			const { session, signOut, initOAuth } = (await import(
				/* @vite-ignore */ sessionModule
			)) as typeof import('../../src/lib/oauth/session.svelte');
			const sdkUrl = performance
				.getEntriesByType('resource')
				.find(({ name }) => /\/deps\/@atproto_oauth-client-browser\.js(?:\?|$)/.test(name))?.name;
			if (!sdkUrl) throw new Error('Missing optimized OAuth SDK');
			const { OAuthResponseError, TokenInvalidError } = (await import(
				/* @vite-ignore */ sdkUrl
			)) as typeof import('@atproto/oauth-client-browser');
			const client = getOAuthClient();
			const getter = client['sessionGetter'];
			const order: string[] = [];
			const runtime = client['runtime'];
			const key = await runtime.generateKey(['ES256']);
			if (seed) {
				await getter.setStored(viewer, {
					dpopKey: key,
					authMethod: { method: 'none' },
					tokenSet: {
						sub: viewer,
						iss: location.origin,
						aud: location.origin,
						access_token: 'test-access',
						refresh_token: 'test-refresh',
						scope: 'atproto',
						token_type: 'DPoP',
						expires_at:
							failure === 'network' || failure === 'network-then-invalid-grant'
								? '2000-01-01T00:00:00Z'
								: undefined,
					},
				});
				localStorage.setItem('nagi.did', viewer);
			}
			let refreshes = 0;
			const server = {
				dpopKey: key,
				serverMetadata: {},
				runtime,
				refresh: async () => {
					refreshes++;
					if (failure === 'network') throw new Error('Failed to fetch');
					if (failure === 'unavailable') {
						throw new OAuthResponseError(new Response('', { status: 503 }), {
							error: 'server_error',
						});
					}
					if (failure === 'network-then-invalid-grant' && refreshes === 1) {
						throw new Error('Failed to fetch');
					}
					throw new OAuthResponseError(new Response('', { status: 400 }), {
						error: 'invalid_grant',
						error_description: 'did:plc:private secret',
					});
				},
				issuer: location.origin,
				authMethod: { method: 'none' },
				clientMetadata: { redirect_uris: [location.origin + '/oauth/callback'] },
				exchangeCode: async () => ({
					sub: viewer,
					iss: location.origin,
					aud: location.origin,
					access_token: 'test-access-2',
					refresh_token: 'test-refresh-2',
					scope: 'atproto',
					token_type: 'DPoP',
				}),
				revoke: async () => {
					order.push('revoke');
					if (failure === 'revoke') throw new TypeError('Failed to fetch');
				},
			} as unknown as import('@atproto/oauth-client-browser').OAuthServerAgent;
			client['serverFactory'].fromIssuer = async () => server;
			const account = client['createSession'](server, viewer);
			session.set(account);
			let currentDid: string | undefined;
			session.subscribe((current) => (currentDid = current?.did));
			const events: Event[] = [];
			const vercel: Event[] = [];
			window.umami = {
				track: (build) => {
					if (typeof build !== 'function') throw new Error('Unexpected raw payload');
					events.push(
						build({
							website: 'test',
							hostname: location.hostname,
							language: 'ja',
							screen: '1280x720',
							url: location.href,
						}),
					);
				},
			};
			window.va = (_type, payload) => vercel.push(payload as Event);
			window.oauthProbe = {
				events,
				vercel,
				order,
				did: () => currentDid,
				saved: async () => (await getter.getStored(viewer)) !== undefined,
				signOut,
				refresh: () => getter.getSession(viewer, true),
				restore: initOAuth,
				remove: () => getter.delStored(viewer, new TokenInvalidError(viewer)),
				refreshes: () => refreshes,
				relogin: async () => {
					await client['stateStore'].set('test-state', {
						iss: location.origin,
						dpopKey: key,
						authMethod: { method: 'none' },
						verifier: 'test-verifier',
					});
					await client.callback(new URLSearchParams({ state: 'test-state', code: 'test-code' }));
					return (await getter.getStored(viewer))?.tokenSet.refresh_token;
				},
			};
		},
		{ viewer, seed, failure } as const,
	);
	return page;
}

async function expectEvents(page: Page, names: string[]) {
	const recorded = await page.evaluate(() => window.oauthProbe.events);
	expect(recorded.map(({ name }) => name)).toEqual(names);
	const vercel = await page.evaluate(() => window.oauthProbe.vercel);
	expect(vercel).toEqual([]);
	expect(recorded.every(({ url }) => url === '/oauth')).toBe(true);
	expect(JSON.stringify(recorded)).not.toMatch(/did:plc:|test-access|test-refresh|secret/);
}

for (const failure of [undefined, 'revoke'] as const) {
	test(`manual logout counts once even across tabs (revoke failure: ${Boolean(failure)})`, async ({
		context,
	}) => {
		const source = await openTab(context, { seed: true, failure });
		const receiver = await openTab(context);
		const signedOut = await source.evaluate(() =>
			window.oauthProbe.signOut().then(
				() => true,
				() => false,
			),
		);
		expect(signedOut).toBe(!failure);
		expect(await source.evaluate(() => window.oauthProbe.order)).toEqual(['push', 'revoke']);
		await receiver.waitForFunction(() => !window.oauthProbe.did());
		expect(await source.evaluate(() => window.oauthProbe.saved())).toBe(false);
		await expectEvents(source, ['oauth_sign_out']);
		await expectEvents(receiver, []);
	});
}

test('account data deletion syncs logout without sending a termination event', async ({
	context,
}) => {
	const source = await openTab(context, { seed: true });
	const receiver = await openTab(context);
	await source.evaluate(() => window.oauthProbe.signOut('data-deletion'));
	await receiver.waitForFunction(() => !window.oauthProbe.did());
	await expectEvents(source, []);
	await expectEvents(receiver, []);
});

test('refresh rejection sends one classified event from the source', async ({ context }) => {
	const source = await openTab(context, { seed: true, failure: 'invalid-grant' });
	const receiver = await openTab(context);
	await source.evaluate(() => window.oauthProbe.refresh().catch(() => undefined));
	await receiver.waitForFunction(() => !window.oauthProbe.did());
	await expectEvents(source, ['oauth_session_refresh_rejected']);
	const [event] = await source.evaluate(() => window.oauthProbe.events);
	expect(event.data).toMatchObject({
		failure: 'refresh-rejected',
		stage: 'token',
		oauthError: 'invalid_grant',
		reason: 'other',
		storedSession: false,
	});
	await expectEvents(receiver, []);
});

for (const failure of ['network', 'unavailable'] as const) {
	test(`a temporary refresh failure keeps the session in every tab (${failure})`, async ({
		context,
	}) => {
		const source = await openTab(context, { seed: true, failure });
		const receiver = await openTab(context);
		await source.evaluate(() => window.oauthProbe.refresh().catch(() => undefined));
		expect(await source.evaluate(() => window.oauthProbe.saved())).toBe(true);
		expect(await source.evaluate(() => window.oauthProbe.did())).toBe(viewer);
		expect(await receiver.evaluate(() => window.oauthProbe.did())).toBe(viewer);
		await expectEvents(source, []);
		await expectEvents(receiver, []);
	});
}

test('a rejection after a temporary failure is reported separately', async ({ context }) => {
	const source = await openTab(context, { seed: true, failure: 'network-then-invalid-grant' });
	await source.evaluate(() => window.oauthProbe.refresh().catch(() => undefined));
	expect(await source.evaluate(() => window.oauthProbe.saved())).toBe(true);
	// 通信の復帰で、待たずに試し直す。
	await source.evaluate(() => window.dispatchEvent(new Event('online')));
	await source.waitForFunction(() => !window.oauthProbe.did());
	expect(await source.evaluate(() => window.oauthProbe.refreshes())).toBe(2);
	await expectEvents(source, ['oauth_session_refresh_rejected']);
	const [event] = await source.evaluate(() => window.oauthProbe.events);
	expect(event.data?.failure).toBe('refresh-rejected-after-transient');
});

test('logging in again replaces the saved session without counting it as lost', async ({
	context,
}) => {
	const source = await openTab(context, { seed: true });
	expect(await source.evaluate(() => window.oauthProbe.relogin())).toBe('test-refresh-2');
	expect(await source.evaluate(() => window.oauthProbe.order)).toEqual(['revoke']);
	await expectEvents(source, []);
	// 置き換えの後の喪失は、これまでどおり数える。
	await source.evaluate(() => window.oauthProbe.remove());
	await expectEvents(source, ['oauth_session_lost_other']);
});

test('concurrent deletions without Web Locks count only the committed removal', async ({
	context,
}) => {
	const tabs = [
		await openTab(context, { seed: true, withoutLocks: true }),
		await openTab(context, { withoutLocks: true }),
	];
	await Promise.all(tabs.map((page) => page.evaluate(() => window.oauthProbe.remove())));
	const names = await Promise.all(
		tabs.map((page) => page.evaluate(() => window.oauthProbe.events.map(({ name }) => name))),
	);
	expect(names.flat()).toEqual(['oauth_session_lost_other']);
	for (const [index, page] of tabs.entries()) {
		await page.waitForFunction(() => !window.oauthProbe.did());
		await expectEvents(
			page,
			names[index].filter((name) => name !== undefined),
		);
	}
});

test('a missing or failed deletion does not send a termination event', async ({ context }) => {
	const missing = await openTab(context);
	await missing.evaluate(() => window.oauthProbe.refresh().catch(() => undefined));
	await expectEvents(missing, []);
	const source = await openTab(context, { seed: true });
	const succeeded = await source.evaluate(async () => {
		const remove = IDBObjectStore.prototype.delete;
		IDBObjectStore.prototype.delete = function (key) {
			if (this.name === 'session') throw new DOMException('test failure', 'InvalidStateError');
			return remove.call(this, key);
		};
		return await window.oauthProbe.remove().then(
			() => true,
			() => false,
		);
	});
	expect(succeeded).toBe(false);
	expect(await source.evaluate(() => window.oauthProbe.saved())).toBe(true);
	await expectEvents(source, []);
});

test('network failure keeps the session available for recovery', async ({ context }) => {
	const source = await openTab(context, { seed: true, failure: 'network' });
	await source.evaluate(() => window.oauthProbe.restore());
	expect(await source.evaluate(() => window.oauthProbe.did())).toBe(viewer);
	expect(await source.evaluate(() => window.oauthProbe.saved())).toBe(true);
	await expectEvents(source, ['oauth_restore_recovered']);
});
