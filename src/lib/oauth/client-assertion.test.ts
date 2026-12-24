/**
 * AUTH-24〜26: ライブラリの OAuthServerAgent を実物で使い、通信だけを差し替える。
 * ライブラリが要求の組み立てを変えたら、ここで署名の付け外しが外れたと分かる。
 */
import {
	FetchRequestError,
	OAuthServerAgent,
	type OAuthAuthorizationServerMetadata,
} from '@atproto/oauth-client-browser';
import { describe, expect, it, vi } from 'vitest';
import { classifyFailure } from '$lib/errors/failure-kind';
import { resolveFailureServer } from '$lib/errors/failure-server';
import {
	CLIENT_ASSERTION_TYPE,
	createClientAssertionFetch,
	PUBLIC_CLIENT_MEMORY_MS,
} from './client-assertion';
import { clientAssertionUrl, isTransientRefreshFailure } from './client';

const CLIENT_ID = 'https://nagi.suibari.com/client-metadata.json';
const ASSERTION_URL = 'https://nagi-api.suibari.com/api/oauth/client-assertion';
const ISSUER = 'https://pds.example';
const DID = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz';

const serverMetadata = {
	issuer: ISSUER,
	authorization_endpoint: `${ISSUER}/oauth/authorize`,
	pushed_authorization_request_endpoint: `${ISSUER}/oauth/par`,
	token_endpoint: `${ISSUER}/oauth/token`,
	revocation_endpoint: `${ISSUER}/oauth/revoke`,
	token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
	dpop_signing_alg_values_supported: ['ES256'],
} as unknown as OAuthAuthorizationServerMetadata;

const clientMetadata = {
	client_id: CLIENT_ID,
	redirect_uris: ['https://nagi.suibari.com/oauth/callback'],
	token_endpoint_auth_method: 'none',
	dpop_bound_access_tokens: true,
} as never;

type Sent = { url: string; params: URLSearchParams; headers: Headers; json?: unknown };

const json = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const tokenResponse = (refreshToken = 'refresh-2') =>
	json(200, {
		access_token: 'access-2',
		token_type: 'DPoP',
		refresh_token: refreshToken,
		scope: 'atproto',
		sub: DID,
		expires_in: 300,
	});

let issued = 0;

/** 認可サーバーと署名の口を1つの偽の通信で演じる。 */
function network(
	authServer: (sent: Sent) => Response,
	signer: (sent: Sent) => Response | Promise<Response> = () =>
		json(200, { clientAssertionType: CLIENT_ASSERTION_TYPE, clientAssertion: `jwt-${++issued}` }),
) {
	issued = 0;
	const toAuthServer: Sent[] = [];
	const toSigner: Sent[] = [];
	const others: string[] = [];
	const fetch = vi.fn(async (request: Request) => {
		if (request.url === ASSERTION_URL) {
			const text = await request.text();
			const sent = {
				url: request.url,
				params: new URLSearchParams(),
				headers: request.headers,
				json: JSON.parse(text),
			};
			toSigner.push(sent);
			return signer(sent);
		}
		if (request.url.startsWith(ISSUER + '/oauth/')) {
			const sent = {
				url: request.url,
				params: new URLSearchParams(await request.text()),
				headers: request.headers,
			};
			toAuthServer.push(sent);
			return authServer(sent);
		}
		others.push(request.url);
		return json(200, {});
	}) as unknown as typeof globalThis.fetch;
	return { fetch, toAuthServer, toSigner, others };
}

// DPoP の証明は署名の付け外しに関わらないので、形だけの鍵で足りる。
const dpopKey = {
	algorithms: ['ES256'],
	bareJwk: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' },
	createJwt: async () => 'eyJ.dpop.proof',
} as never;

function agent(fetch: typeof globalThis.fetch) {
	return new OAuthServerAgent(
		{ method: 'none' },
		dpopKey,
		serverMetadata,
		clientMetadata,
		{ get: async () => undefined, set: async () => {}, del: async () => {} } as never,
		{
			resolveFromIdentity: async () => ({ metadata: serverMetadata, pds: new URL(ISSUER) }),
		} as never,
		// アクセストークンの ath にだけ使う。値は検証しない。
		{ sha256: async () => 'ath' } as never,
		undefined,
		fetch,
	);
}

const tokenSet = {
	iss: ISSUER,
	sub: DID,
	aud: ISSUER,
	scope: 'atproto',
	access_token: 'access-1',
	refresh_token: 'refresh-1',
	token_type: 'DPoP',
} as never;

function wrapped(net: ReturnType<typeof network>, now = () => 0) {
	return createClientAssertionFetch({
		clientId: CLIENT_ID,
		assertionUrl: ASSERTION_URL,
		fetch: net.fetch,
		now,
	});
}

describe('署名を付ける要求（AUTH-24）', () => {
	it('PAR・更新・失効に署名を付け、DPoP の証明はそのまま残す', async () => {
		const net = network((sent) =>
			sent.url.endsWith('/par')
				? json(201, { request_uri: 'urn:x', expires_in: 60 })
				: sent.url.endsWith('/token')
					? tokenResponse()
					: new Response(null, { status: 200 }),
		);
		const server = agent(wrapped(net));
		await server.request('pushed_authorization_request', { scope: 'atproto' } as never);
		await server.refresh(tokenSet);
		await server.revoke('access-1');

		expect(net.toAuthServer.map((sent) => new URL(sent.url).pathname)).toEqual([
			'/oauth/par',
			'/oauth/token',
			'/oauth/revoke',
		]);
		for (const [index, sent] of net.toAuthServer.entries()) {
			expect(sent.params.get('client_id')).toBe(CLIENT_ID);
			expect(sent.params.get('client_assertion_type')).toBe(CLIENT_ASSERTION_TYPE);
			expect(sent.params.get('client_assertion')).toBe(`jwt-${index + 1}`);
			expect(sent.headers.get('dpop')).toMatch(/^ey/);
		}
		expect(net.toAuthServer[1].params.get('refresh_token')).toBe('refresh-1');
	});

	it('署名の口には要求先のURLだけを送り、トークンを送らない', async () => {
		const net = network(() => tokenResponse());
		await agent(wrapped(net)).refresh(tokenSet);
		expect(net.toSigner.map((sent) => sent.json)).toEqual([{ endpoint: `${ISSUER}/oauth/token` }]);
		expect(JSON.stringify(net.toSigner)).not.toMatch(/refresh-1|access-1|dpop/i);
	});

	it('認可サーバーへの要求でないものには付けない', async () => {
		const net = network(() => tokenResponse());
		const fetch = wrapped(net);
		await fetch('https://pds.example/xrpc/com.atproto.repo.getRecord?repo=x');
		await fetch(
			new Request('https://pds.example/xrpc/com.atproto.repo.createRecord', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ client_id: CLIENT_ID }),
			}),
		);
		// 他のクライアントの client_id や、すでに署名を持つ本文には触れない。
		for (const body of [
			`client_id=${encodeURIComponent('https://other.example/client-metadata.json')}`,
			`client_id=${encodeURIComponent(CLIENT_ID)}&client_assertion=already`,
		]) {
			await fetch(`${ISSUER}/oauth/token`, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body,
			});
		}
		expect(net.toSigner).toHaveLength(0);
		expect(net.toAuthServer.map((sent) => sent.params.has('client_assertion_type'))).toEqual([
			false,
			false,
		]);
	});
});

describe('切り替え直後の食い違い（AUTH-25）', () => {
	const publicClientRejection = () =>
		json(400, {
			error: 'invalid_client',
			error_description:
				'Client is configured for no authentication, but credentials were provided',
		});

	it('公開クライアントとして覚えている認可サーバーには、同じ更新のトークンで署名を外して送り直す', async () => {
		const net = network((sent) =>
			sent.params.has('client_assertion') ? publicClientRejection() : tokenResponse(),
		);
		const result = await agent(wrapped(net)).refresh(tokenSet);
		expect(result.refresh_token).toBe('refresh-2');
		expect(
			net.toAuthServer.map((sent) => [
				sent.params.get('refresh_token'),
				sent.params.has('client_assertion'),
			]),
		).toEqual([
			['refresh-1', true],
			['refresh-1', false],
		]);
	});

	it('PAR で公開クライアントと分かったら、直後の認可コードの交換では署名を付けない', async () => {
		const net = network((sent) => {
			if (sent.params.has('client_assertion')) return publicClientRejection();
			return sent.url.endsWith('/par')
				? json(201, { request_uri: 'urn:x', expires_in: 60 })
				: tokenResponse();
		});
		let now = 0;
		const server = agent(wrapped(net, () => now));
		await server.request('pushed_authorization_request', { scope: 'atproto' } as never);
		now += 60_000;
		await server.exchangeCode('code-1', 'v'.repeat(43));
		expect(
			net.toAuthServer.map((sent) => [
				new URL(sent.url).pathname,
				sent.params.has('client_assertion'),
			]),
		).toEqual([
			['/oauth/par', true],
			['/oauth/par', false],
			['/oauth/token', false],
		]);
		// 覚えている間は署名の口を呼ばない。
		expect(net.toSigner).toHaveLength(1);

		// 覚えが切れたら、また署名を付けて試す。
		now += PUBLIC_CLIENT_MEMORY_MS;
		await server.refresh(tokenSet);
		expect(net.toAuthServer.at(-2)?.params.has('client_assertion')).toBe(true);
	});

	it('覚えている間に認可サーバーが切り替えを読み込んだら、署名を付けて送り直し、覚えを消す', async () => {
		let confidential = false;
		const net = network((sent) => {
			if (confidential !== sent.params.has('client_assertion'))
				return json(400, { error: 'invalid_client', error_description: 'mismatch' });
			return sent.url.endsWith('/par')
				? json(201, { request_uri: 'urn:x', expires_in: 60 })
				: tokenResponse();
		});
		const server = agent(wrapped(net));
		await server.request('pushed_authorization_request', { scope: 'atproto' } as never);
		confidential = true;
		await server.refresh(tokenSet);
		await server.refresh(tokenSet);
		expect(net.toAuthServer.map((sent) => sent.params.has('client_assertion'))).toEqual([
			true,
			false,
			false,
			true,
			true,
		]);
	});

	it('署名を見ずに通す認可サーバー（公式PDS）には送り直さない', async () => {
		const net = network(() => tokenResponse());
		await agent(wrapped(net)).refresh(tokenSet);
		expect(net.toAuthServer).toHaveLength(1);
	});

	it('送り直しも通らなければ、最初の拒否をライブラリへ返す', async () => {
		const net = network((sent) =>
			sent.params.has('client_assertion')
				? json(400, { error: 'invalid_client', error_description: 'bad signature' })
				: json(400, {
						error: 'invalid_client',
						error_description: 'Client requires private_key_jwt authentication',
					}),
		);
		await expect(agent(wrapped(net)).refresh(tokenSet)).rejects.toMatchObject({
			error: 'invalid_client',
			errorDescription: 'bad signature',
		});
	});

	it('invalid_client 以外の拒否では送り直さない', async () => {
		const net = network(() => json(400, { error: 'invalid_grant' }));
		await expect(agent(wrapped(net)).refresh(tokenSet)).rejects.toMatchObject({
			error: 'invalid_grant',
		});
		expect(net.toAuthServer).toHaveLength(1);
	});
});

describe('署名を得られないとき（AUTH-26）', () => {
	it('通信の失敗では認可サーバーへ送らず、Nagiのサーバーを宛先にした一時的な失敗として投げる', async () => {
		const net = network(
			() => tokenResponse(),
			() => {
				throw new TypeError('Failed to fetch');
			},
		);
		const error = await agent(wrapped(net))
			.refresh(tokenSet)
			.catch((caught: unknown) => caught);
		expect(net.toAuthServer).toHaveLength(0);
		expect(error).toBeInstanceOf(FetchRequestError);
		expect((error as FetchRequestError).request.url).toBe(ASSERTION_URL);
		expect(isTransientRefreshFailure(error)).toBe(true);
		expect(classifyFailure(error)).toBe('unavailable');
		expect(resolveFailureServer(error)).toEqual({ kind: 'nagi' });
	});

	it.each([429, 503])('署名の口の %i は一時的な失敗として扱う', async (status) => {
		const net = network(
			() => tokenResponse(),
			() => json(status, { error: 'RateLimitExceeded' }),
		);
		const error = await agent(wrapped(net))
			.refresh(tokenSet)
			.catch((caught: unknown) => caught);
		expect(net.toAuthServer).toHaveLength(0);
		expect((error as FetchRequestError).statusCode).toBe(status);
		expect(isTransientRefreshFailure(error)).toBe(true);
		expect(resolveFailureServer(error)).toEqual({ kind: 'nagi' });
	});

	it('署名の形でない応答も失敗にする', async () => {
		const net = network(
			() => tokenResponse(),
			() => json(200, { clientAssertion: 'x' }),
		);
		await expect(agent(wrapped(net)).refresh(tokenSet)).rejects.toBeInstanceOf(FetchRequestError);
		expect(net.toAuthServer).toHaveLength(0);
	});
});

describe('clientAssertionUrl', () => {
	it('AppView のURLから作り、検証用の上書きを優先する', () => {
		expect(clientAssertionUrl('https://nagi-api.suibari.com', undefined)).toBe(ASSERTION_URL);
		expect(clientAssertionUrl('https://nagi-api.suibari.com/', '  ')).toBe(ASSERTION_URL);
		expect(clientAssertionUrl('https://nagi-api.suibari.com', 'https://signer.example/a')).toBe(
			'https://signer.example/a',
		);
	});
});
