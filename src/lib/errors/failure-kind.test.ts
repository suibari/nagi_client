import { afterEach, describe, expect, it, vi } from 'vitest';
import { XRPCError } from '@atproto/xrpc';
import {
	OAuthResolverError,
	OAuthResponseError,
	TokenRefreshError,
	TokenRevokedError,
	FetchResponseError,
} from '@atproto/oauth-client';
import { classifyFailure } from './failure-kind';

// UI-24: ライブラリが実際に投げる形で分類を確かめる。
function response(status: number): Response {
	return new Response('{}', { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('classifyFailure', () => {
	it.each([500, 502, 503, 504, 429])('XRPCError %i はサーバー障害', (status) => {
		expect(classifyFailure(new XRPCError(status))).toBe('unavailable');
	});

	it('408 はサーバー障害（XRPCError は未知の 4xx を 400 に丸めるので、ステータスを持つ他の形で見る）', () => {
		expect(classifyFailure(Object.assign(new Error('timeout'), { status: 408 }))).toBe(
			'unavailable',
		);
	});

	it.each([400, 403, 404, 413])('XRPCError %i は内容の拒否', (status) => {
		expect(classifyFailure(new XRPCError(status, 'InvalidRequest'))).toBe('rejected');
	});

	it('XRPCError 401 は認証', () => {
		expect(classifyFailure(new XRPCError(401, 'InvalidToken'))).toBe('auth');
	});

	it('応答が無い fetch の失敗は、XRPCError に包まれていてもサーバーに届かない扱い', () => {
		const cause = new TypeError('Failed to fetch');
		expect(classifyFailure(cause)).toBe('unavailable');
		expect(classifyFailure(XRPCError.from(cause))).toBe('unavailable');
		expect(classifyFailure(new TypeError('Load failed'))).toBe('unavailable');
		expect(classifyFailure(new TypeError('NetworkError when attempting to fetch resource.'))).toBe(
			'unavailable',
		);
	});

	it('打ち切りはサーバーに届かない扱い', () => {
		expect(classifyFailure(new DOMException('timed out', 'TimeoutError'))).toBe('unavailable');
		expect(classifyFailure(new DOMException('aborted', 'AbortError'))).toBe('unavailable');
	});

	it('OAuth のメタデータ取得の失敗は cause を見て分類する', () => {
		const down = new OAuthResolverError('Failed to resolve OAuth server metadata', {
			cause: new FetchResponseError(response(503), 503, 'Service Unavailable'),
		});
		expect(classifyFailure(down)).toBe('unavailable');
		const unreachable = new OAuthResolverError('Failed to resolve OAuth server metadata', {
			cause: new TypeError('Failed to fetch'),
		});
		expect(classifyFailure(unreachable)).toBe('unavailable');
		const notFound = new OAuthResolverError('Failed to resolve identity', {
			cause: new FetchResponseError(response(404), 404, 'Not Found'),
		});
		expect(classifyFailure(notFound)).toBe('rejected');
	});

	it('OAuth の応答エラーはステータスと error で分類する', () => {
		expect(classifyFailure(new OAuthResponseError(response(503), { error: 'server_error' }))).toBe(
			'unavailable',
		);
		expect(
			classifyFailure(new OAuthResponseError(response(400), { error: 'invalid_request' })),
		).toBe('rejected');
		expect(classifyFailure(new OAuthResponseError(response(400), { error: 'invalid_grant' }))).toBe(
			'auth',
		);
	});

	it('トークンの更新・失効の拒否は認証', () => {
		expect(classifyFailure(new TokenRefreshError('did:plc:a', 'The session was revoked'))).toBe(
			'auth',
		);
		expect(classifyFailure(new TokenRevokedError('did:plc:a'))).toBe('auth');
	});

	it('AppView の ApiRequestError と同じ形も同じ分類', () => {
		const apiError = Object.assign(new Error('Bad Gateway'), { status: 502, code: undefined });
		expect(classifyFailure(apiError)).toBe('unavailable');
		const rejected = Object.assign(new Error('nope'), { status: 400, code: 'invalid' });
		expect(classifyFailure(rejected)).toBe('rejected');
	});

	it('オフラインは何より先に判定する', () => {
		vi.stubGlobal('navigator', { onLine: false });
		expect(classifyFailure(new XRPCError(400))).toBe('offline');
		expect(classifyFailure(new TypeError('Failed to fetch'))).toBe('offline');
	});

	it('分類できないものはその他', () => {
		expect(classifyFailure(new Error('something else'))).toBe('unknown');
		expect(classifyFailure(undefined)).toBe('unknown');
		expect(classifyFailure('oops')).toBe('unknown');
	});
});
