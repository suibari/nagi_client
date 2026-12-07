import { error } from '@sveltejs/kit';
import type { OmikujiPaperView } from '$lib/api/types';

export const prerender = false;

export const load = async () => {
	if (!import.meta.env.DEV) return error(404, 'Not found');
	const files = import.meta.glob<{ default: OmikujiPaperView }>('./demo.local.json');
	return { demo: (await files['./demo.local.json']?.())?.default };
};
