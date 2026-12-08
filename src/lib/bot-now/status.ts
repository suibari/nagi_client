import { m } from '$lib/i18n/i18n.svelte';

/** UI-14: biorhythm の status を表示用のラベルにする。知らない status は出さない。 */
export function botNowStatusLabel(status: string): string {
	switch (status) {
		case 'Study':
			return m.botNowStudy();
		case 'FreeTime':
			return m.botNowFreeTime();
		case 'Relax':
			return m.botNowRelax();
		case 'Sleep':
			return m.botNowSleep();
		case 'WakeUp':
			return m.botNowWakeUp();
		default:
			return '';
	}
}
