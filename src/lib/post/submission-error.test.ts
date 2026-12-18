import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { XRPCError } from '@atproto/xrpc';
import { setLocalePreference } from '$lib/i18n/i18n.svelte';
import { PostSubmissionError, postSubmissionErrorMessage } from './submission-error';

const UNAVAILABLE = 'サーバーに接続できないため、時間をおいて、もう一度お試しください。';

beforeEach(() => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	setLocalePreference('ja');
});

describe('postSubmissionErrorMessage（POST-09）', () => {
	it.each([
		['image-upload', '画像をアップロードできませんでした。'],
		['link-card-upload', 'リンクカードの画像をアップロードできませんでした。'],
		['record-create', '投稿を保存できませんでした。'],
	] as const)('段階を伝え、サーバー障害では時間をおくよう案内する: %s', (stage, lead) => {
		const cause = new XRPCError(503);
		const error = new PostSubmissionError(stage, cause);
		expect(error.cause).toBe(cause);
		expect(postSubmissionErrorMessage(error)).toBe(`${lead}${UNAVAILABLE}`);
	});

	it('応答が無い失敗も同じ文言で、通信状態のせいにしない', () => {
		const error = new PostSubmissionError(
			'record-create',
			XRPCError.from(new TypeError('Failed to fetch')),
		);
		const message = postSubmissionErrorMessage(error);
		expect(message).toBe(`投稿を保存できませんでした。${UNAVAILABLE}`);
		expect(message).not.toMatch(/通信状態|接続を確認/);
	});

	it('does not blame the connection when the server rejected the post', () => {
		const rejected = Object.assign(new Error('Reply root is not a kossori post'), { status: 400 });
		const message = postSubmissionErrorMessage(new PostSubmissionError('record-create', rejected));
		expect(message).toContain('受け付けてもらえませんでした');
		expect(message).not.toContain('通信状態');
	});

	it.each([408, 429, 500, 502])('%d はサーバー障害として扱う', (status) => {
		const cause = Object.assign(new Error('transient'), { status });
		expect(postSubmissionErrorMessage(new PostSubmissionError('record-create', cause))).toContain(
			UNAVAILABLE,
		);
	});

	it('401 は内容の拒否にせず、ログインし直すよう案内する', () => {
		const cause = Object.assign(new Error('expired'), { status: 401 });
		const message = postSubmissionErrorMessage(new PostSubmissionError('record-create', cause));
		expect(message).toBe('投稿を保存できませんでした。もう一度ログインしてから、お試しください。');
	});

	it('接続を確認して、はオフラインのときだけ', () => {
		vi.stubGlobal('navigator', { onLine: false });
		expect(
			postSubmissionErrorMessage(
				new PostSubmissionError('image-upload', new TypeError('Failed to fetch')),
			),
		).toBe(
			'画像をアップロードできませんでした。インターネットに接続されていないようです。接続を確認して、もう一度お試しください。',
		);
	});

	it('uses an actionable fallback for an unclassified failure', () => {
		expect(postSubmissionErrorMessage(new Error('unknown'))).toBe(
			'投稿できませんでした。もう一度お試しください。',
		);
	});

	it('英語でも同じ分類の文言', () => {
		setLocalePreference('en');
		expect(
			postSubmissionErrorMessage(new PostSubmissionError('record-create', new XRPCError(503))),
		).toBe(
			'Could not save the post. The server could not be reached. Please wait a while and try again.',
		);
	});
});
