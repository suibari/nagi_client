import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { XRPCError } from '@atproto/xrpc';
import { FetchRequestError, OAuthResolverError } from '@atproto/oauth-client';
import { ApiRequestError } from '$lib/api/appview';
import { setLocalePreference } from '$lib/i18n/i18n.svelte';
import { describeFailure } from './failure-message';
import {
	authStartServer,
	NAGI_SERVER,
	resolveFailureServer,
	serverForHost,
	type FailureServer,
} from './failure-server';

// UI-24: 接続できないサーバーを名指しする。
const LEAD = '投稿を保存できませんでした。';
const userPds: FailureServer = { kind: 'user', host: 'pds.example.com' };
const unreachable = (url: string) =>
	new FetchRequestError(new Request(url), undefined, undefined, {
		cause: new TypeError('Failed to fetch'),
	});

beforeEach(() => {
	setLocalePreference('ja');
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.restoreAllMocks();
	setLocalePreference('ja');
});

describe('serverForHost', () => {
	it('Nagi・Bluesky・それ以外に振り分ける', () => {
		expect(serverForHost('pds.nagi.nexus')).toEqual(NAGI_SERVER);
		expect(serverForHost('nagi-api.suibari.com')).toEqual(NAGI_SERVER);
		for (const host of [
			'bsky.social',
			'plc.directory',
			'api.bsky.app',
			'video.bsky.app',
			'morel.us-east.host.bsky.network',
		])
			expect(serverForHost(host)).toEqual({ kind: 'bluesky', host });
		expect(serverForHost('PDS.Example.com')).toEqual(userPds);
		expect(serverForHost(null)).toBeNull();
	});
});

describe('resolveFailureServer', () => {
	it('エラーが宛先を持てば、操作の接続先より優先する', () => {
		expect(resolveFailureServer(unreachable('https://pds.nagi.nexus/xrpc/x'), userPds)).toEqual(
			NAGI_SERVER,
		);
		const wrapped = XRPCError.from(unreachable('https://pds.example.com/xrpc/x'));
		expect(resolveFailureServer(wrapped, NAGI_SERVER)).toEqual(userPds);
	});

	it('宛先が無ければ操作の接続先を使う', () => {
		expect(resolveFailureServer(new XRPCError(503), userPds)).toEqual(userPds);
		expect(resolveFailureServer(new XRPCError(503), () => userPds)).toEqual(userPds);
		expect(resolveFailureServer(new XRPCError(503))).toBeNull();
	});

	it('AppView の直接の応答は Nagi', () => {
		const direct = new ApiRequestError(503, undefined, 'down');
		expect(resolveFailureServer(direct, userPds)).toEqual(NAGI_SERVER);
	});

	it('PDS を経由した AppView の応答は、経由先に届かなかったときだけ Nagi', () => {
		const upstream = new ApiRequestError(502, 'UpstreamFailure', 'x', {}, undefined, true);
		const timeout = new ApiRequestError(504, 'UpstreamTimeout', 'x', {}, undefined, true);
		const other = new ApiRequestError(503, undefined, 'x', {}, undefined, true);
		expect(resolveFailureServer(upstream, userPds)).toEqual(NAGI_SERVER);
		expect(resolveFailureServer(timeout, userPds)).toEqual(NAGI_SERVER);
		// PDS 自身の障害か AppView の障害か決めきれないので名指ししない。
		expect(resolveFailureServer(other, userPds)).toBeNull();
		// 別の失敗の理由として包まれていても同じ。
		expect(resolveFailureServer(new Error('wrap', { cause: other }), userPds)).toBeNull();
	});

	it('ハンドルの解決に失敗したログインは、解決先の bsky.social を名指す', () => {
		const handle = OAuthResolverError.from(
			new TypeError('Failed to fetch'),
			'Failed to resolve identity: alice.nagi.nexus',
		);
		expect(resolveFailureServer(handle, authStartServer)).toEqual({
			kind: 'bluesky',
			host: 'bsky.social',
		});
		const did = OAuthResolverError.from(
			new TypeError('Failed to fetch'),
			'Failed to resolve identity: did:plc:abc',
		);
		expect(resolveFailureServer(did, authStartServer)).toBeNull();
		// DID の文書の取得は宛先を残す。
		const plc = OAuthResolverError.from(
			unreachable('https://plc.directory/did:plc:abc'),
			'Failed to resolve identity: alice.nagi.nexus',
		);
		expect(resolveFailureServer(plc, authStartServer)).toEqual({
			kind: 'bluesky',
			host: 'plc.directory',
		});
	});
});

describe('failureMessage の名指し', () => {
	it('接続先ごとの文言（日本語）', () => {
		expect(describeFailure(new XRPCError(503), LEAD, { server: NAGI_SERVER }).message).toBe(
			'投稿を保存できませんでした。Nagiのサーバーに接続できないため、時間をおいて、もう一度お試しください。',
		);
		expect(describeFailure(new XRPCError(503), LEAD, { server: userPds }).message).toBe(
			'投稿を保存できませんでした。ご利用のサーバー（pds.example.com）に接続できないため、時間をおいて、もう一度お試しください。',
		);
		expect(
			describeFailure(unreachable('https://morel.us-east.host.bsky.network/xrpc/x'), LEAD, {
				server: userPds,
			}).message,
		).toBe(
			'投稿を保存できませんでした。Blueskyのサーバー（morel.us-east.host.bsky.network）に接続できないため、時間をおいて、もう一度お試しください。',
		);
		expect(describeFailure(new XRPCError(503), LEAD, { server: null }).message).toBe(
			'投稿を保存できませんでした。サーバーに接続できないため、時間をおいて、もう一度お試しください。',
		);
	});

	it('接続先ごとの文言（英語）', () => {
		setLocalePreference('en');
		const lead = 'Could not save the post.';
		expect(describeFailure(new XRPCError(503), lead, { server: NAGI_SERVER }).message).toBe(
			'Could not save the post. The Nagi server could not be reached. Please wait a while and try again.',
		);
		expect(describeFailure(new XRPCError(503), lead, { server: userPds }).message).toBe(
			'Could not save the post. Your server (pds.example.com) could not be reached. Please wait a while and try again.',
		);
		expect(
			describeFailure(new XRPCError(503), lead, {
				server: { kind: 'bluesky', host: 'bsky.social' },
			}).message,
		).toBe(
			'Could not save the post. The Bluesky server (bsky.social) could not be reached. Please wait a while and try again.',
		);
	});

	it('オフライン・拒否・認証では名指ししない', () => {
		vi.stubGlobal('navigator', { onLine: false });
		expect(describeFailure(new XRPCError(503), LEAD, { server: userPds }).message).not.toMatch(
			/pds\.example\.com/,
		);
		vi.unstubAllGlobals();
		expect(describeFailure(new XRPCError(400), LEAD, { server: userPds }).message).toBe(
			'投稿を保存できませんでした。もう一度お試しください。',
		);
		expect(describeFailure(new XRPCError(401), LEAD, { server: userPds }).message).not.toMatch(
			/pds\.example\.com/,
		);
	});
});
