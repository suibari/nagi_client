/**
 * SEO-11: ライブラリのクライアントを実物で使い、通信と端末の保存領域だけを差し替えて、
 * 失敗の段階・理由の分類と、送る項目に原文が混ざらないことを確かめる。
 */
import { WebcryptoKey } from '@atproto/jwk-webcrypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const umami = vi.hoisted(() => {
	// ライブラリは読み込み時に Web Locks の有無を見る。無いと、拒否のたびに1秒待つ。
	Object.defineProperty(navigator, 'locks', {
		configurable: true,
		value: { request: async (_name: string, _options: unknown, run: () => unknown) => run() },
	});
	return { track: vi.fn() };
});
vi.mock('$lib/analytics/umami', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/analytics/umami')>()),
	trackUmami: umami.track,
}));

import { createClientAssertionFetch, CLIENT_ASSERTION_TYPE } from './client-assertion';
import { NagiOAuthClient, readStoredSession } from './client';
import {
	oauthErrorCode,
	oauthFailureStage,
	oauthRejectionReason,
	reportOAuthDiagnostic,
} from './diagnostics';

import { clearRefreshDeferred } from './refresh-retry';

const DID = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz';
const ORIGIN = 'https://nagi.example';
const CLIENT_ID = `${ORIGIN}/client-metadata.json`;
const CALLBACK = `${ORIGIN}/oauth/callback`;
const ASSERTION_URL = 'https://api.example/api/oauth/client-assertion';
const PDS = 'https://pds.example';
const ISSUER = 'https://auth.example';
const SECRET = 'secret-description did:plc:private';

const json = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** ライブラリが使う範囲だけの IndexedDB。 */
function fakeIndexedDB() {
	const stores = new Map<string, Map<IDBValidKey, unknown>>();
	const fail: { get?: Error } = {};
	const request = (run: () => unknown) => {
		const target = new EventTarget() as EventTarget & { result?: unknown; error?: unknown };
		queueMicrotask(() => {
			try {
				target.result = run();
				target.dispatchEvent(new Event('success'));
			} catch (error) {
				target.error = error;
				target.dispatchEvent(new Event('error'));
			}
		});
		return target;
	};
	const objectStore = (name: string) => {
		const rows = stores.get(name)!;
		return {
			name,
			get: (key: IDBValidKey) =>
				request(() => {
					if (fail.get && name === 'session') throw fail.get;
					return rows.get(key);
				}),
			getKey: (key: IDBValidKey) => request(() => (rows.has(key) ? key : undefined)),
			put: (value: unknown, key: IDBValidKey) => request(() => void rows.set(key, value)),
			delete: (key: IDBValidKey) => request(() => void rows.delete(key)),
		};
	};
	const db = Object.assign(new EventTarget(), {
		createObjectStore(name: string) {
			stores.set(name, new Map());
			return { createIndex: () => undefined };
		},
		transaction() {
			const tx = Object.assign(new EventTarget(), {
				error: null,
				oncomplete: undefined as (() => void) | undefined,
				onabort: undefined as (() => void) | undefined,
				objectStore,
				commit: () => queueMicrotask(() => tx.oncomplete?.()),
				abort: () => queueMicrotask(() => tx.onabort?.()),
			});
			return tx;
		},
		close: () => undefined,
	});
	const factory = {
		open() {
			const opening = { result: db } as unknown as IDBOpenDBRequest;
			queueMicrotask(() => {
				opening.onupgradeneeded?.({ oldVersion: 0, newVersion: 1 } as IDBVersionChangeEvent);
				opening.onsuccess?.({} as Event);
			});
			return opening;
		},
	};
	return { factory, fail };
}

type Handler = (request: Request) => Response | Promise<Response>;
let routes: Record<'identity' | 'resource' | 'metadata' | 'assertion' | 'token', Handler>;
let idb: ReturnType<typeof fakeIndexedDB>;
let client: NagiOAuthClient;

const refused: Handler = () => {
	throw new TypeError('Failed to fetch');
};
const rejected = (error: string, description?: string) => () =>
	json(400, { error, error_description: description });

async function network(request: Request): Promise<Response> {
	const url = new URL(request.url);
	if (url.hostname === 'plc.directory') return routes.identity(request);
	if (url.pathname === '/.well-known/oauth-protected-resource') return routes.resource(request);
	if (url.pathname === '/.well-known/oauth-authorization-server') return routes.metadata(request);
	if (request.url === ASSERTION_URL) return routes.assertion(request);
	if (url.pathname === '/oauth/token') return routes.token(request);
	if (url.pathname === '/oauth/revoke') return new Response(null, { status: 200 });
	return json(404, {});
}

// Node では jose が CryptoKey を作らず、ライブラリの generateKey は使えない。
const generateKey = async () =>
	WebcryptoKey.fromKeypair(
		await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
			'sign',
			'verify',
		]),
		crypto.randomUUID(),
	);

async function store(refreshToken = 'refresh-1') {
	await client['sessionGetter'].setStored(DID, {
		dpopKey: await generateKey(),
		authMethod: { method: 'none' },
		tokenSet: {
			iss: ISSUER,
			sub: DID,
			aud: PDS,
			scope: 'atproto',
			access_token: 'access-1',
			refresh_token: refreshToken,
			token_type: 'DPoP',
			expires_at: '2000-01-01T00:00:00.000Z',
		},
	});
}

const restoreError = () =>
	client.restore(DID).then(
		() => expect.unreachable('restore should fail'),
		(error: unknown) => error,
	);

const sent = () =>
	umami.track.mock.calls.map(([name, , data]) => [name, data] as [string, Record<string, unknown>]);

beforeEach(() => {
	umami.track.mockReset();
	clearRefreshDeferred(DID);
	vi.spyOn(console, 'warn').mockImplementation(() => undefined);
	const storage = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	idb = fakeIndexedDB();
	vi.stubGlobal('indexedDB', idb.factory);
	routes = {
		identity: () =>
			new Response(
				JSON.stringify({
					'@context': ['https://www.w3.org/ns/did/v1'],
					id: DID,
					service: [
						{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS },
					],
				}),
				{ headers: { 'content-type': 'application/did+ld+json' } },
			),
		resource: () => json(200, { resource: PDS, authorization_servers: [ISSUER] }),
		metadata: (request) =>
			json(200, {
				issuer: new URL(request.url).origin,
				authorization_endpoint: `${ISSUER}/oauth/authorize`,
				token_endpoint: `${ISSUER}/oauth/token`,
				revocation_endpoint: `${ISSUER}/oauth/revoke`,
				pushed_authorization_request_endpoint: `${ISSUER}/oauth/par`,
				require_pushed_authorization_requests: true,
				token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
				token_endpoint_auth_signing_alg_values_supported: ['ES256'],
				dpop_signing_alg_values_supported: ['ES256'],
				client_id_metadata_document_supported: true,
			}),
		assertion: () =>
			json(200, { clientAssertionType: CLIENT_ASSERTION_TYPE, clientAssertion: 'jwt' }),
		token: () =>
			json(200, {
				access_token: 'access-2',
				refresh_token: 'refresh-2',
				token_type: 'DPoP',
				scope: 'atproto',
				sub: DID,
				expires_in: 3600,
			}),
	};
	client = new NagiOAuthClient({
		clientMetadata: {
			client_id: CLIENT_ID,
			client_uri: ORIGIN,
			redirect_uris: [CALLBACK],
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
			scope: 'atproto',
			token_endpoint_auth_method: 'none',
			application_type: 'web',
			dpop_bound_access_tokens: true,
		},
		handleResolver: 'https://bsky.social',
		fetch: createClientAssertionFetch({
			clientId: CLIENT_ID,
			assertionUrl: ASSERTION_URL,
			fetch: ((request: Request) => network(request)) as typeof globalThis.fetch,
		}),
	});
});

afterEach(async () => {
	await client.dispose();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('the stage of a failed restore', () => {
	it('restores with the stubbed network (the baseline of the cases below)', async () => {
		await store();
		await expect(client.restore(DID)).resolves.toMatchObject({ did: DID });
	});

	it.each<[string, () => void, string | null, string | null]>([
		['the DID document is broken', () => (routes.identity = () => json(200, {})), 'identity', null],
		['the DID directory is unreachable', () => (routes.identity = refused), 'identity', null],
		[
			'the account moved to another server',
			() =>
				(routes.resource = () =>
					json(200, { resource: PDS, authorization_servers: ['https://moved.example'] })),
			'identity',
			null,
		],
		['the PDS metadata is broken', () => (routes.resource = () => json(200, [])), 'metadata', null],
		[
			'the server metadata is refused',
			() => (routes.metadata = () => json(403, {})),
			'metadata',
			null,
		],
		['the signer is unreachable', () => (routes.assertion = refused), 'assertion', null],
		[
			'the signer answers with an error',
			() => (routes.assertion = () => json(500, {})),
			'assertion',
			null,
		],
		['the token endpoint is unreachable', () => (routes.token = refused), 'token', null],
		['the token response is broken', () => (routes.token = () => json(200, {})), 'token', null],
		[
			'the token endpoint rejects the client',
			() => (routes.token = rejected('invalid_client', SECRET)),
			'token',
			'invalid_client',
		],
		[
			'the token endpoint returns an unlisted error',
			() => (routes.token = rejected('did:plc:private')),
			'token',
			'other',
		],
	])('when %s', async (_name, arrange, stage, code) => {
		await store();
		arrange();
		const error = await restoreError();
		expect([oauthFailureStage(error), oauthErrorCode(error)]).toEqual([stage, code]);
	});

	it('when the browser storage cannot be read', async () => {
		await store();
		idb.fail.get = new Error('Internal error');
		expect(oauthFailureStage(await restoreError())).toBe('storage');
		expect(await client.hasStoredSession(DID)).toBeNull();
	});

	it('when the stored session is already gone', async () => {
		expect(oauthFailureStage(await restoreError())).toBe('storage');
		expect(await client.hasStoredSession(DID)).toBe(false);
	});

	it('is left out when nothing tells', () => {
		expect(oauthFailureStage(new Error('boom'))).toBeNull();
		expect(oauthFailureStage(undefined)).toBeNull();
	});
});

describe('the stored session after a failure', () => {
	it('remains after an unknown failure before signing', async () => {
		await store();
		routes.identity = () => json(200, {});
		await restoreError();
		expect(await client.hasStoredSession(DID)).toBe(true);
		expect(umami.track).not.toHaveBeenCalled();
		// 期限切れのトークンのままなら復元でき、ログアウトした扱いにしないで済む。
		await expect(client.restore(DID, false)).resolves.toMatchObject({ did: DID });
	});

	it('is unknown when the storage does not answer', async () => {
		vi.useFakeTimers();
		try {
			const pending = readStoredSession({ getStored: () => new Promise(() => {}) }, DID, 1000);
			await vi.advanceTimersByTimeAsync(1000);
			expect(await pending).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('the reason of a rejected refresh', () => {
	it.each([
		// 公式の oauth-provider
		['Refresh token replayed', 'replayed'],
		['Invalid refresh token', 'invalid-token'],
		['Session expired', 'expired'],
		['Refresh token expired', 'expired'],
		['Client authentication method mismatch (expected none, got private_key_jwt)', 'auth-mismatch'],
		[
			'The session was initiated with a different key than the client assertion currently used',
			'auth-mismatch',
		],
		['Token was not issued to this client', 'auth-mismatch'],
		['private_key_jwt jti reused', 'other'],
		// Tranquil
		['Refresh token reuse detected, token family revoked', 'replayed'],
		['Refresh token has expired', 'expired'],
		['Session has reached its maximum lifetime', 'expired'],
		['Client authentication key does not match the session', 'auth-mismatch'],
		['Client authentication key was removed, session revoked', 'auth-mismatch'],
		[SECRET, 'other'],
		[undefined, 'other'],
	])('%s → %s', async (description, reason) => {
		await store();
		routes.token = rejected('invalid_grant', description);
		const error = await restoreError();
		expect(oauthRejectionReason(error)).toBe(reason);
		expect(await client.hasStoredSession(DID)).toBe(false);
		const [[name, data], ...rest] = sent();
		expect(rest).toEqual([]);
		expect(name).toBe('oauth_session_refresh_rejected');
		expect(data).toMatchObject({
			failure: 'refresh-rejected',
			stage: 'token',
			oauthError: 'invalid_grant',
			reason,
			storedSession: false,
		});
	});
});

describe('what is sent', () => {
	it('never contains the DID, tokens, hosts or the original text', async () => {
		for (const arrange of [
			() => (routes.identity = () => json(200, {})),
			() => (routes.metadata = () => json(403, {})),
			() => (routes.assertion = () => json(500, { error: SECRET })),
			() => (routes.token = rejected(SECRET, SECRET)),
			() => (routes.token = rejected('invalid_grant', SECRET)),
		]) {
			const before = routes;
			routes = { ...routes };
			await store();
			arrange();
			const error = await restoreError();
			reportOAuthDiagnostic('restore-failed', { error, did: DID, storedSession: true });
			routes = before;
		}
		expect(sent()).toHaveLength(6);
		expect(
			JSON.stringify([umami.track.mock.calls, vi.mocked(console.warn).mock.calls]),
		).not.toMatch(/did:|secret|access-|refresh-\d|example|jwt|Failed to|initiated/);
	});
});

describe('returning from authorization', () => {
	async function callback(params: Record<string, string> = {}) {
		await client['stateStore'].set('state-1', {
			iss: ISSUER,
			dpopKey: await generateKey(),
			authMethod: { method: 'none' },
			verifier: 'verifier',
			appState: undefined,
		});
		return client.callback(
			new URLSearchParams({ state: 'state-1', iss: ISSUER, code: 'code-1', ...params }),
			{ redirect_uri: CALLBACK },
		);
	}
	const callbackError = (params?: Record<string, string>) =>
		callback(params).then(
			() => expect.unreachable('callback should fail'),
			(error: unknown) => error,
		);

	it('does not count the replaced session as lost', async () => {
		await store();
		await callback();
		const stored = await client['sessionGetter'].getStored(DID);
		expect(stored?.tokenSet.refresh_token).toBe('refresh-2');
		expect(umami.track).not.toHaveBeenCalled();
	});

	it('still counts a session lost outside a callback', async () => {
		await store();
		await callback();
		await client.revoke(DID);
		expect(sent()).toEqual([
			['oauth_session_lost_other', expect.objectContaining({ storedSession: false })],
		]);
	});

	it('tells the callback itself from the stages inside it', async () => {
		const denied = await callbackError({ error: 'access_denied', error_description: SECRET });
		expect([oauthFailureStage(denied), oauthErrorCode(denied)]).toEqual([
			'callback',
			'access_denied',
		]);
		expect(oauthFailureStage(await callbackError({ iss: 'https://other.example' }))).toBe(
			'callback',
		);
		expect(oauthFailureStage(await callbackError({ state: 'unknown' }))).toBe('callback');
		routes.assertion = refused;
		expect(oauthFailureStage(await callbackError())).toBe('assertion');
		routes.assertion = () =>
			json(200, { clientAssertionType: CLIENT_ASSERTION_TYPE, clientAssertion: 'jwt' });
		routes.token = rejected('invalid_grant', 'Invalid code');
		const code = await callbackError();
		expect([oauthFailureStage(code), oauthRejectionReason(code)]).toEqual(['token', 'other']);
	});
});
