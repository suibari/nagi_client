/** OGサービスが描くカード。名前はVercel・Workerの関数名（/api/<name>）と揃える。 */
export const CARD_NAMES = [
	'profile-card',
	'post-card',
	'advent-card',
	'wrapped-card',
	'omikuji-card',
] as const;

export type CardName = (typeof CARD_NAMES)[number];

export const isCardName = (value: string): value is CardName =>
	(CARD_NAMES as readonly string[]).includes(value);
