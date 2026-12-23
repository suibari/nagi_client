import type { BlueskyMoodImportView } from '$lib/api/types';
import { dateLocale, m } from '$lib/i18n/i18n.svelte';
import type { BridgeErrorKind } from './actions';
import { importRetryAfter, localDateKey } from './mood-import';

/** 開始・取消の失敗の文言（再認可と準備中は呼び出し側で別に出す）。 */
export function moodImportErrorMessage(kind: BridgeErrorKind): string {
	switch (kind) {
		case 'not_registered':
			return m.bridgeMoodNotRegistered();
		case 'rate_limited':
			return m.bridgeMoodRateLimited();
		case 'queue_full':
			return m.bridgeMoodQueueFull();
		case 'activity_analysis_paused':
			return m.bridgeMoodActivityPaused();
		default:
			return m.bridgeMoodActionFailed();
	}
}

const longDate = (key: string) =>
	new Date(`${key}T12:00:00`).toLocaleDateString(dateLocale(), {
		year: 'numeric',
		month: 'long',
		day: 'numeric',
	});

/** 再開できる時刻の文言。まだ先でなければ undefined。 */
export function moodImportRetryText(
	view: Pick<BlueskyMoodImportView, 'retryAfter'> | undefined,
	now = new Date(),
): string | undefined {
	const at = importRetryAfter(view, now);
	if (!at) return undefined;
	const time = at.toLocaleString(dateLocale(), {
		month: 'long',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
	});
	return m.bridgeMoodRetryAfter({ time });
}

/** 状態の説明（PROFILE-11）。件数や待ち人数は出さない。 */
export function moodImportStatusText(view: BlueskyMoodImportView): string {
	switch (view.state) {
		case 'queued':
			return m.bridgeMoodQueued();
		case 'scoring':
			return m.bridgeMoodScoring();
		case 'done': {
			const from = localDateKey(view.windowStart);
			const to = localDateKey(view.windowEnd);
			return from && to
				? m.bridgeMoodReady({ from: longDate(from), to: longDate(to) })
				: m.bridgeMoodReadyNoRange();
		}
		case 'insufficient':
			return m.bridgeMoodInsufficient();
		case 'failed':
			if (view.error === 'actor_unavailable') return m.bridgeMoodFailedActorUnavailable();
			if (view.error === 'expired') return m.bridgeMoodFailedExpired();
			return m.bridgeMoodFailedFetch();
		case 'canceled':
			return m.bridgeMoodCanceled();
		default:
			return m.bridgeMoodNone();
	}
}
