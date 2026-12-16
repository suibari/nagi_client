import { json } from '@sveltejs/kit';
import { announcements } from '$lib/announcements/announcements';
import { announcementBodyProblems, plainAnnouncementBody } from '$lib/announcements/body';

export const prerender = true;

/**
 * AppView が Push の文面を読む口（NOTIFY-13）。取り下げたものは載せず、本文の記号は外す。
 * ビルドで必ず通るので、使えない書き方（UI-23）もここで止める。
 */
export function GET(): Response {
	for (const { id, body } of announcements)
		for (const [locale, source] of Object.entries(body)) {
			const problems = announcementBodyProblems(source);
			if (problems.length)
				throw new Error(`お知らせ ${id}（${locale}）に使えない書き方: ${problems.join('・')}`);
		}
	return json({
		announcements: announcements
			.filter((item) => !item.withdrawn)
			.map((item) => ({
				...item,
				body: { ja: plainAnnouncementBody(item.body.ja), en: plainAnnouncementBody(item.body.en) },
			})),
	});
}
