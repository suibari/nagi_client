import type {
	ActorView,
	AdventCalendarView,
	AdventCardView,
	AdventOrnamentView,
	AdventPresentMessage,
} from '$lib/api/types';
import { adventPresentText } from '$lib/og/html';

/**
 * アドベントカレンダー（12/1〜12/25）の表示まわりの純粋な計算。
 * 日付の区切りは AppView と同じ JST 0:00（カードの 4:00 境界ではない）。
 */

/** カレンダーが開く最後の日。25日はカードではなく、みんなの飾りとプレゼントカード（SEASON-18〜21）。 */
export const ADVENT_DAYS = 25;
/** カードのある最後の日（SEASON-01）。 */
export const ADVENT_CARD_DAYS = 24;
const JST_OFFSET_MS = 9 * 60 * 60_000;

/** JST の暦。 */
function jst(now: number) {
	const date = new Date(now + JST_OFFSET_MS);
	return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

/** その年の 12/day JST 0:00。 */
export function adventPublishAt(year: number, day: number): number {
	return Date.UTC(year, 11, day) - JST_OFFSET_MS;
}

/** いまの暦の年（JST）。1月のうちは前年のカレンダーを指す。 */
export function adventYear(now = Date.now()): number {
	const { year, month } = jst(now);
	return month === 1 ? year - 1 : year;
}

/** メニューに出す期間。12/1 0:00 〜 1/7 いっぱい（JST）。それ以外はページだけ残す。 */
export function isAdventMenuSeason(now = Date.now()): boolean {
	const { month, day } = jst(now);
	return month === 12 || (month === 1 && day <= 7);
}

/** 公開済みの最新の日（0〜25）。 */
export function adventOpenedDay(year: number, now = Date.now()): number {
	let opened = 0;
	for (let day = 1; day <= ADVENT_DAYS; day += 1)
		if (adventPublishAt(year, day) <= now) opened = day;
	return opened;
}

export function isAdventDay(value: unknown): value is number {
	return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= ADVENT_DAYS;
}

/** `?day=3` の読み取り。カードのある日（1〜24）以外や数字以外は無視する。 */
export function parseAdventDayParam(value: string | null): number | undefined {
	if (!value || !/^\d{1,2}$/.test(value)) return undefined;
	const day = Number(value);
	return isAdventDay(day) && day <= ADVENT_CARD_DAYS ? day : undefined;
}

/** 通知の reasonUri（at://did/advent/2026-12-03）から日付を取り出す。 */
export function adventDayFromReasonUri(uri: string): number | undefined {
	const match = /\/advent\/\d{4}-12-(\d{2})$/.exec(uri);
	return match ? parseAdventDayParam(String(Number(match[1]))) : undefined;
}

/**
 * ツリーの段。下から 6・5・4・4・3・2 個で 24 日。てっぺんの星は飾りを置かない装飾。
 * 日付は飾りを電飾でつなぐ順（段ごとに左右を折り返す）に並べる。
 */
const ROWS = [6, 5, 4, 4, 3, 2] as const;
/** 段の高さ（%）。下から。 */
const ROW_Y = [83, 70.5, 58.5, 47, 36, 25.5] as const;
/** 木の頂点と裾（%）。SVG の形と合わせる。 */
export const TREE_TOP_Y = 9;
export const TREE_BASE_Y = 91;
const TREE_HALF_WIDTH = 46;
/** 星の位置。飾りは置かない（SEASON-22）。 */
export const ADVENT_STAR = { x: 50, y: 10 } as const;

export type AdventSlot = { day: number; x: number; y: number };

/** その高さでの木の半幅（%）。 */
export function treeHalfWidth(y: number): number {
	return ((y - TREE_TOP_Y) / (TREE_BASE_Y - TREE_TOP_Y)) * TREE_HALF_WIDTH;
}

/** 24 日ぶんの飾りの位置。x, y は木の箱に対する % 。 */
export function adventSlots(): AdventSlot[] {
	const slots: AdventSlot[] = [];
	let day = 1;
	ROWS.forEach((count, row) => {
		const y = ROW_Y[row];
		// 端の飾りが枝からはみ出さないよう、半幅の 8 割に収める。
		const half = treeHalfWidth(y) * 0.8;
		const xs = Array.from({ length: count }, (_, i) => 50 - half + (2 * half * i) / (count - 1));
		if (row % 2 === 1) xs.reverse();
		for (const x of xs) slots.push({ day: day++, x: round(x), y });
	});
	return slots;
}

const round = (value: number) => Math.round(value * 100) / 100;

/** 電飾のパス（SVG の viewBox 0 0 100 100、preserveAspectRatio="none" 前提）。 */
export function garlandPath(slots: AdventSlot[]): string {
	return slots
		.map((slot, index) => {
			if (index === 0) return `M ${slot.x} ${slot.y}`;
			const prev = slots[index - 1];
			// 同じ段は少したわませ、段をまたぐところはそのまま上る。
			const sag = prev.y === slot.y ? 2.2 : 0;
			const cx = (prev.x + slot.x) / 2;
			const cy = (prev.y + slot.y) / 2 + sag;
			return `Q ${round(cx)} ${round(cy)} ${slot.x} ${slot.y}`;
		})
		.join(' ');
}

export type AdventLocale = 'ja' | 'en';

export const adventTitle = (card: AdventCardView, locale: AdventLocale) =>
	locale === 'ja' ? card.titleJa : card.titleEn;
export const adventComment = (card: AdventCardView, locale: AdventLocale) =>
	locale === 'ja' ? card.commentJa : card.commentEn;

/**
 * カードのリンク。OGP はこの URL から引いたカードの画像になる。
 * 英語で見ている人のシェアは、画像も英語にする（lang=en）。日本語は既定なので付けない。
 */
export function adventShareUrl(origin: string, day: number, locale: AdventLocale = 'ja'): string {
	return `${origin}/advent?day=${day}${locale === 'en' ? '&lang=en' : ''}`;
}

/** カードの持ち主（自分）のときだけ、まだ開封演出を見ていない日を古い順に。 */
export function unopenedOwnDays(
	cards: AdventCardView[],
	viewerDid: string | undefined,
	openedDays: readonly number[],
): number[] {
	if (!viewerDid) return [];
	return cards
		.filter((card) => card.actor.did === viewerDid && !openedDays.includes(card.day))
		.map((card) => card.day)
		.sort((a, b) => a - b);
}

/**
 * ミュートした相手のカードを伏せる（SEASON-03）。AppView の mutedDays に、手元のミュート一覧で
 * 伏せる日を足す。公開の取得へ落ちたときや、ミュートした直後の古い結果でも中身を出さないため。
 */
export function hideMutedAdventCards(
	calendar: Pick<AdventCalendarView, 'cards' | 'mutedDays' | 'unavailableDays'>,
	isMuted: (did: string) => boolean,
): { cards: AdventCardView[]; mutedDays: number[]; unavailableDays: number[] } {
	const cards = calendar.cards.filter((card) => !isMuted(card.actor.did));
	const hidden = calendar.cards.filter((card) => isMuted(card.actor.did)).map((card) => card.day);
	const mutedDays = [...new Set([...(calendar.mutedDays ?? []), ...hidden])]
		.filter((day) => !cards.some((card) => card.day === day))
		.sort((a, b) => a - b);
	// SEASON-15: 重なる日はミュートとして扱う（AppView と同じ）。
	const unavailableDays = [...new Set(calendar.unavailableDays ?? [])]
		.filter((day) => !mutedDays.includes(day) && !cards.some((card) => card.day === day))
		.sort((a, b) => a - b);
	return { cards, mutedDays, unavailableDays };
}

/**
 * みんなの飾りの枠（SEASON-18・19）。AppView（shared-configs の ADVENT_ORNAMENT_SOCKETS）と同じ値で、
 * 25日に最初の人たちはこの位置に灯る。1000 分率。日ごとの飾り・番号札から余白を取って星より下に置き、
 * 枠どうしもアバターの丸が重ならない間隔にしてある。25日より前は、ここに光の点を日ごとに増やしていく。
 */
export const ADVENT_ORNAMENT_SOCKETS: readonly { x: number; y: number }[] = [
	[500, 280],
	[440, 345],
	[560, 345],
	[385, 445],
	[500, 450],
	[615, 445],
	[310, 535],
	[450, 535],
	[550, 535],
	[710, 535],
	[370, 610],
	[500, 605],
	[650, 600],
	[310, 675],
	[450, 675],
	[550, 675],
	[690, 675],
	[150, 780],
	[305, 755],
	[430, 755],
	[570, 755],
	[695, 755],
	[850, 780],
	[240, 820],
	[365, 820],
	[500, 815],
	[635, 820],
	[760, 820],
	[100, 895],
	[200, 895],
	[300, 895],
	[400, 895],
	[500, 895],
	[600, 895],
	[700, 895],
	[800, 895],
	[900, 895],
].map(([x, y]) => ({ x, y }));

/** 枠に光の点を灯す順。木の上下左右に散らばるよう、固定の並びにしてある（人や人数によらない）。 */
const PRELUDE_ORDER: readonly number[] = ADVENT_ORNAMENT_SOCKETS.map((_, index) => index).sort(
	(a, b) => ((a * 23) % 37) - ((b * 23) % 37),
);

/**
 * 25日より前に灯す光の点（SEASON-18）。25日にアバターに変わる枠の位置に、開いた日数に応じて
 * 増やし、24日にすべての枠が灯る。数は開いた日数だけで決め、対象者の人数を表さない。
 */
export function adventPreludeLights(openedDay: number): { x: number; y: number }[] {
	if (openedDay <= 0 || openedDay >= ADVENT_DAYS) return [];
	const count = Math.round((ADVENT_ORNAMENT_SOCKETS.length * openedDay) / ADVENT_CARD_DAYS);
	return PRELUDE_ORDER.slice(0, count).map((index) => ADVENT_ORNAMENT_SOCKETS[index]);
}

export type AdventOrnamentMode = 'avatar' | 'dot';

/** ほかの人の飾りの描き方（SEASON-19）。ログイン中は人数によらずアバター、ゲストは光の点。 */
export function adventOrnamentMode(viewerDid: string | undefined): AdventOrnamentMode {
	return viewerDid ? 'avatar' : 'dot';
}

/**
 * カードに選ばれた人のみんなの飾りを外す（SEASON-19）。その人は番号付きの飾りで見えている。
 * 人の情報が付いていない飾り（ゲスト・ミュートした相手）は照合できないので残す。位置は付け替えない。
 */
export function hideSelectedAdventOrnaments(
	ornaments: readonly AdventOrnamentView[],
	cards: readonly AdventCardView[],
): AdventOrnamentView[] {
	const selected = new Set(cards.map((card) => card.actor.did));
	return ornaments.filter((o) => !o.actor || !selected.has(o.actor.did));
}

/**
 * 手元のミュート一覧で、飾りの人の情報を外す（SEASON-19）。ゲストには人の情報を出さないので、
 * AppView が付けていても外す（古いキャッシュや公開の取得へ落ちたとき向け）。
 */
export function hideAdventOrnamentActors(
	ornaments: readonly AdventOrnamentView[],
	viewerDid: string | undefined,
	isMuted: (did: string) => boolean,
): AdventOrnamentView[] {
	return ornaments.map(({ x, y, actor, present }) =>
		viewerDid && actor && !isMuted(actor.did)
			? { x, y, actor, ...(present ? { present } : {}) }
			: { x, y },
	);
}

/**
 * プレゼントカードの手紙を開けたかは、既読の openedDays の 25 で持つ（SEASON-20）。
 * 25日にはカードが無いので、日ごとのカードと重ならない。
 */
export const ADVENT_PRESENT_OPENED_DAY = ADVENT_DAYS;

/**
 * プレゼントカードを、日ごとのカードと同じ形にする。日付は 25日、文は botたんが書いた個別の文面、
 * 無ければ定型文（SEASON-23）。
 */
export function adventPresentCard(
	actor: ActorView,
	year: number,
	message?: AdventPresentMessage,
): AdventCardView {
	return {
		year,
		day: ADVENT_DAYS,
		actor,
		...adventPresentText(message),
		publishedAt: new Date(adventPublishAt(year, ADVENT_DAYS)).toISOString(),
	};
}

/** プレゼントカードのリンク（SEASON-21）。値は推測できない乱数で、人を指す値を入れない。 */
export function adventPresentShareUrl(
	origin: string,
	token: string,
	locale: AdventLocale = 'ja',
): string {
	return `${origin}/advent?present=${encodeURIComponent(token)}${locale === 'en' ? '&lang=en' : ''}`;
}

export { adventPresentText, parseAdventPresentToken } from '$lib/og/html';
