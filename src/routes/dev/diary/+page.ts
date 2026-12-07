import { dev } from '$app/environment';
import { error } from '@sveltejs/kit';

/** APIもDBも使わず、日記のノート表示とページめくりを確かめる開発専用ページ。 */
export const prerender = false;

export const load = () => {
	if (!dev) error(404, 'Not found');
	return {};
};
