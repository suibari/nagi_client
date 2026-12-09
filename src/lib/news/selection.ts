import type { NewsPage, NewsView, RecommendedNewsView } from '$lib/api/types';
import type { UnreadView } from '$lib/unread/watermark.svelte';
import { byNewestFirst } from './order';
import { newsDayOf } from './day';

/** 「おすすめの理由：〜」に出す関心ジャンル。おすすめ以外のカードでは undefined。 */
export const recommendedReason = (news: NewsView | RecommendedNewsView) =>
	'reason' in news ? (news.reason?.genre ?? news.reason?.keyword) : undefined;

/**
 * 右サイドバーの候補にする期間。ニュースは6時間ごとのスロットでまとめて公開されるので、
 * 最新の候補からこの幅に入るもの（＝最新スロットぶん）だけを比べる。
 */
const PICK_WINDOW_MS = 6 * 60 * 60 * 1000;

const newsTime = (news: Pick<NewsView, 'createdAt' | 'indexedAt'>) =>
	Date.parse(news.createdAt || news.indexedAt) || 0;

/**
 * 右サイドバーに出すニュースを、最新スロットから1件だけ選ぶ。
 *
 * 読んだ人が自分の話としてコメントしやすい記事（talkScore が高い記事）を最優先にし、
 * 同点なら未読 → 関心ジャンルのおすすめ → 新しい順で決める。古い高得点記事が居座らないよう、
 * 最新の候補から6時間以内に絞って比べる。talkScore の無い記事（導入前の承認）は最下位。
 */
export function pickSidebarNews(
	page: NewsPage,
	view: UnreadView | undefined,
): NewsView | RecommendedNewsView | undefined {
	const recommended = page.recommended ?? [];
	// 新着側に紛れたおすすめにも理由ラベルを出すため、おすすめ側の記事に差し替える。
	const byUri = new Map(recommended.map((news) => [news.uri, news]));
	const seen = new Set<string>();
	const candidates = byNewestFirst([
		...page.items.map((news) => byUri.get(news.uri) ?? news),
		...recommended,
	]).filter((news) => {
		if (seen.has(news.uri)) return false;
		seen.add(news.uri);
		return true;
	});
	const newest = candidates[0];
	if (!newest) return undefined;
	const since = newsTime(newest) - PICK_WINDOW_MS;
	return pickBest(
		candidates.filter((news) => newsTime(news) >= since),
		view,
	);
}

/**
 * 右サイドバーと共通の順位づけ（NEWS-01）。talkScore → 未読 → 関心おすすめの順に比べ、
 * 安定ソートなので残りの同点は渡した順（新しい順）のまま。
 */
function pickBest<T extends NewsView | RecommendedNewsView>(
	candidates: T[],
	view: UnreadView | undefined,
): T | undefined {
	const rank = (news: T) => [
		news.talkScore ?? -1,
		view?.isUnread(news) ? 1 : 0,
		recommendedReason(news) ? 1 : 0,
	];
	return [...candidates].sort((a, b) => {
		const [ra, rb] = [rank(a), rank(b)];
		return rb[0] - ra[0] || rb[1] - ra[1] || rb[2] - ra[2];
	})[0];
}

/**
 * ニュース一覧の「今日のおすすめ」。渡された一覧のうち最も新しい JST 暦日のニュースから、
 * 右サイドバーと同じ順位づけで1件選ぶ。閲覧数やリアクション数は使わない。
 */
export function pickTodayNews<T extends NewsView | RecommendedNewsView>(
	items: T[],
	view: UnreadView | undefined,
): T | undefined {
	const sorted = byNewestFirst(items);
	const day = sorted[0] && newsDayOf(sorted[0]);
	if (!day) return undefined;
	return pickBest(
		sorted.filter((news) => newsDayOf(news) === day),
		view,
	);
}
