import type { CardName } from '../card-names.js';
import adventCard from './advent-card.js';
import type { FunctionRequest, ImageFunctionResponse } from './ogp.js';
import omikujiCard from './omikuji-card.js';
import postCard from './post-card.js';
import profileCard from './profile-card.js';
import wrappedCard from './wrapped-card.js';

type CardHandler = (
	request: FunctionRequest,
	response: ImageFunctionResponse,
) => Promise<void> | void;

export const CARD_HANDLERS: Record<CardName, CardHandler> = {
	'profile-card': profileCard,
	'post-card': postCard,
	'advent-card': adventCard,
	'wrapped-card': wrappedCard,
	'omikuji-card': omikujiCard,
};
