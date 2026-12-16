import { json } from '@sveltejs/kit';
import { announcements } from '$lib/announcements/announcements';

export const prerender = true;

/** AppView が Push の文面を読む口（NOTIFY-13）。取り下げたものは載せない。 */
export function GET(): Response {
	return json({ announcements: announcements.filter((item) => !item.withdrawn) });
}
