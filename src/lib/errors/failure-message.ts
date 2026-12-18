import { m } from '$lib/i18n/i18n.svelte';
import { classifyFailure, type FailureKind } from './failure-kind';

/** 分類ごとに、操作に固有の文言で置き換えるもの。無ければ「もう一度お試しください」系。 */
export type FailureOverrides = Partial<Record<'rejected' | 'auth' | 'unknown', string>>;

/**
 * 失敗を、何ができなかったか（lead）と分類ごとの理由・次の行動を組み合わせた文言にする（UI-24）。
 * 画面には分類した文言だけを出すので、元のエラーはコンソールに残す。
 */
export function failureMessage(
	error: unknown,
	lead: string,
	overrides: FailureOverrides = {},
): string {
	return describeFailure(error, lead, overrides).message;
}

export function describeFailure(
	error: unknown,
	lead: string,
	overrides: FailureOverrides = {},
): { kind: FailureKind; message: string } {
	const kind = classifyFailure(error);
	console.error(`[failure] ${kind}`, error, (error as { cause?: unknown } | null)?.cause);
	return { kind, message: failureMessageFor(kind, lead, overrides) };
}

export function failureMessageFor(
	kind: FailureKind,
	lead: string,
	overrides: FailureOverrides = {},
): string {
	switch (kind) {
		case 'offline':
			return m.failureOffline({ lead });
		case 'unavailable':
			return m.failureUnavailable({ lead });
		case 'auth':
			return overrides.auth ?? m.failureAuth({ lead });
		case 'rejected':
			return overrides.rejected ?? m.failureRetry({ lead });
		default:
			return overrides.unknown ?? m.failureRetry({ lead });
	}
}
