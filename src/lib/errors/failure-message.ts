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

/**
 * 失敗を、何ができなかったか（lead）と分類ごとの理由・次の行動を組み合わせた文言にする（UI-24）。
 * 画面には分類した文言だけを出すので、元のエラーはコンソールに残す。
 */
export function failureMessage(error: unknown, lead: string, options: FailureOptions = {}): string {
	return describeFailure(error, lead, options).message;
}

export function describeFailure(
	error: unknown,
	lead: string,
	options: FailureOptions = {},
): { kind: FailureKind; message: string } {
	const kind = classifyFailure(error);
	console.error(`[failure] ${kind}`, error, (error as { cause?: unknown } | null)?.cause);
	const server = kind === 'unavailable' ? resolveFailureServer(error, options.server) : null;
	return { kind, message: failureMessageFor(kind, lead, options, server) };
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
