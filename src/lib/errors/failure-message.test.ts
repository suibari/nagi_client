import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { XRPCError } from '@atproto/xrpc';
import { setLocalePreference } from '$lib/i18n/i18n.svelte';
import { ja } from '$lib/i18n/ja';
import { en } from '$lib/i18n/en';
import {
	describeFailure,
	errorTextMessage,
	failureMessageFor,
	linksToServiceStatus,
} from './failure-message';
import { NAGI_SERVER, type FailureServer } from './failure-server';
import type { FailureKind } from './failure-kind';

const kinds: FailureKind[] = ['offline', 'unavailable', 'rejected', 'auth', 'unknown'];
const FORBIDDEN = /PDS|com\.atproto|app\.bsky|com\.suibari|\b[1-5]\d\d\b|Failed to fetch/;

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	setLocalePreference('ja');
});

describe('describeFailure', () => {
	it('サーバー障害では時間をおくよう案内し、通信状態のせいにしない', () => {
		setLocalePreference('ja');
		const message = describeFailure(new XRPCError(503), '投稿を保存できませんでした。').message;
		expect(message).toBe(
			'投稿を保存できませんでした。サーバーに接続できないため、時間をおいて、もう一度お試しください。',
		);
		expect(message).not.toMatch(/通信状態|接続を確認/);
	});

	it('接続を確認して、はオフラインのときだけ', () => {
		setLocalePreference('ja');
		for (const kind of kinds) {
			const message = failureMessageFor(kind, 'X。');
			expect(message.includes('接続を確認')).toBe(kind === 'offline');
		}
	});

	it('内容の拒否などは操作に固有の文言で置き換えられる', () => {
		expect(describeFailure(new XRPCError(400), 'X。', { rejected: '固有' }).message).toBe('固有');
		expect(describeFailure(new Error('?'), 'X。', { unknown: '汎用' }).message).toBe('汎用');
	});

	it('生のエラー文・ステータス・NSID・PDS を画面に出さない（日本語・英語）', () => {
		for (const locale of ['ja', 'en'] as const) {
			setLocalePreference(locale);
			for (const kind of kinds) {
				expect(failureMessageFor(kind, 'Lead.')).not.toMatch(FORBIDDEN);
			}
		}
	});

	it('英語でも分類ごとの文言を組み立てる', () => {
		setLocalePreference('en');
		expect(
			describeFailure(new TypeError('Failed to fetch'), 'Could not start login.').message,
		).toBe(
			'Could not start login. The server could not be reached. Please wait a while and try again.',
		);
	});
});

describe('稼働状況へのリンク（UI-27）', () => {
	const link = (error: unknown, server?: FailureServer) =>
		describeFailure(error, 'X。', { server }).statusLink;

	it('Nagiのサーバーを名指しするときだけ添える', () => {
		expect(link(new XRPCError(503), NAGI_SERVER)).toBe(true);
		expect(link(new XRPCError(503), { kind: 'user', host: 'pds.example.com' })).toBe(false);
		expect(link(new XRPCError(503), { kind: 'bluesky', host: 'bsky.social' })).toBe(false);
		expect(link(new XRPCError(503))).toBe(false);
	});

	it('Nagiへの操作でも、接続の失敗でなければ添えない', () => {
		expect(link(new XRPCError(401), NAGI_SERVER)).toBe(false);
		expect(link(new XRPCError(400), NAGI_SERVER)).toBe(false);
		expect(link(new Error('?'), NAGI_SERVER)).toBe(false);
		vi.stubGlobal('navigator', { onLine: false });
		expect(link(new TypeError('Failed to fetch'), NAGI_SERVER)).toBe(false);
	});

	it('固定の文言の文字列も受け取り、リンクは添えない', () => {
		expect(errorTextMessage('固定')).toBe('固定');
		expect(errorTextMessage(null)).toBe('');
		expect(linksToServiceStatus('Nagiのサーバーに接続できない')).toBe(false);
		expect(linksToServiceStatus(null)).toBe(false);
	});
});

describe('失敗の文言', () => {
	const keys = [
		'failureUnavailable',
		'failureUnavailableNagi',
		'failureUnavailableHost',
		'failureUnavailableBluesky',
		'failureOffline',
		'failureAuth',
		'failureRetry',
		'loginStartLead',
		'loginStartCheckHandle',
		'signupStartLead',
		'oauthCompleteLead',
		'oauthRestoreLead',
	] satisfies (keyof typeof ja)[];

	it('両言語にそろっていて、PDS や NSID を含まない', () => {
		for (const key of keys) {
			expect(en[key], key).toBeDefined();
			for (const catalog of [ja, en]) {
				const value = catalog[key];
				const text =
					typeof value === 'function'
						? (value as (p: never) => string)({ lead: '', host: 'example.com' } as never)
						: value;
				if (typeof text === 'string')
					expect(text, key).not.toMatch(/PDS|com\.atproto|com\.suibari/);
			}
		}
	});

	it('サーバー障害の日本語は敬語で終わる', () => {
		expect(ja.failureUnavailable({ lead: '' })).toMatch(/ください。$/);
		expect(ja.failureUnavailableNagi({ lead: '' })).toMatch(/ください。$/);
		expect(ja.failureUnavailableHost({ lead: '', host: 'x' })).toMatch(/ください。$/);
		expect(ja.failureUnavailableBluesky({ lead: '', host: 'x' })).toMatch(/ください。$/);
		expect(ja.failureOffline({ lead: '' })).toMatch(/ください。$/);
	});
});
