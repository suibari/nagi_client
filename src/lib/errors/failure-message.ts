import { m } from '$lib/i18n/i18n.svelte';
import { classifyFailure, type FailureKind } from './failure-kind';
import { resolveFailureServer, type FailureServer, type FailureServerHint } from './failure-server';

/**
 * 分類ごとに、操作に固有の文言で置き換えるもの（無ければ「もう一度お試しください」系）と、
 * 操作の接続先（エラーから宛先が分からないときに名指しする相手）。
 */
export type FailureOptions = Partial<Record<'rejected' | 'auth' | 'unknown', string>> & {
	server?: FailureServerHint;
};

/** 失敗の文言と、稼働状況へのリンクを添えるか（UI-27）。前の失敗のリンクが残らないよう1つの値で持つ。 */
export type FailureText = { message: string; statusLink: boolean };

/** エラーの欄が持つ値。入力の誤りなど、固定の文言は文字列のまま入れる。 */
export type ErrorText = string | FailureText;

export const errorTextMessage = (error: ErrorText | null | undefined): string =>
	typeof error === 'string' ? error : (error?.message ?? '');

export const linksToServiceStatus = (error: ErrorText | null | undefined): boolean =>
	typeof error === 'object' && error !== null && error.statusLink;

/** Nagi のサーバーを名指しするときだけ、稼働状況へのリンクを添える（UI-27）。 */
export const failureText = (message: string, server: FailureServer | null): FailureText => ({
	message,
	statusLink: server?.kind === 'nagi',
});

/**
 * 失敗を、何ができなかったか（lead）と分類ごとの理由・次の行動を組み合わせた文言にする（UI-24）。
 * 画面には分類した文言だけを出すので、元のエラーはコンソールに残す。
 */
export function describeFailure(
	error: unknown,
	lead: string,
	options: FailureOptions = {},
): FailureText & { kind: FailureKind } {
	const kind = classifyFailure(error);
	console.error(`[failure] ${kind}`, error, (error as { cause?: unknown } | null)?.cause);
	const server = kind === 'unavailable' ? resolveFailureServer(error, options.server) : null;
	return { kind, ...failureText(failureMessageFor(kind, lead, options, server), server) };
}

/** 接続できないときの文言。サーバーが分からなければ名指ししない。 */
export function unavailableMessage(lead: string, server: FailureServer | null = null): string {
	if (server?.kind === 'nagi') return m.failureUnavailableNagi({ lead });
	if (server?.kind === 'bluesky') return m.failureUnavailableBluesky({ lead, host: server.host });
	if (server?.kind === 'user') return m.failureUnavailableHost({ lead, host: server.host });
	return m.failureUnavailable({ lead });
}

export function failureMessageFor(
	kind: FailureKind,
	lead: string,
	options: FailureOptions = {},
	server: FailureServer | null = null,
): string {
	switch (kind) {
		case 'offline':
			return m.failureOffline({ lead });
		case 'unavailable':
			return unavailableMessage(lead, server);
		case 'auth':
			return options.auth ?? m.failureAuth({ lead });
		case 'rejected':
			return options.rejected ?? m.failureRetry({ lead });
		default:
			return options.unknown ?? m.failureRetry({ lead });
	}
}
