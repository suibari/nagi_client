import { i18n } from '$lib/i18n/i18n.svelte';
import type { OmikujiKnotView } from '$lib/api/types';

export function hideMutedOmikujiKnot(
	knot: OmikujiKnotView,
	isMuted: (did: string) => boolean,
): OmikujiKnotView {
	if (knot.muted || (knot.actor && isMuted(knot.actor.did)))
		return { slot: knot.slot, muted: true };
	return knot;
}

/** おみくじの公開URL（SEASON-12）。1人1年1枚なので DID と年で決まる。 */
export const omikujiShareUrl = (origin: string, did: string, year: number) =>
	`${origin}/hatsunagi/${encodeURIComponent(did)}${year ? `?year=${year}` : ''}`;

/** 結ばれたおみくじのタイトルは日本語のまま（元ネタの言葉遊びを訳さない）。 */
export const omikujiLocale = () => (i18n.locale === 'ja' ? 'ja' : 'en');

export { omikujiNumber, toKanjiNumber } from '$lib/og/omikuji';
