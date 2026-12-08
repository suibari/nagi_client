import { isNewerPosition, type ReadPosition } from '$lib/unread/watermark.svelte';

/**
 * フィードの「読んだ範囲」（FEED-13）。新しい順に並べ、重なる範囲はまとめる。
 * oldest が null の範囲は、それより前をすべて含む（初めて開いた時点より前の投稿）。
 */
export type ReadRange = { newest: ReadPosition; oldest: ReadPosition | null };
export type ReadRangesState = { initialized: boolean; ranges: ReadRange[] };

export const MAX_READ_RANGES = 20;

const cmp = (a: ReadPosition, b: ReadPosition) =>
	isNewerPosition(a, b) ? 1 : isNewerPosition(b, a) ? -1 : 0;

export function isValidPosition(value: unknown): value is ReadPosition {
	if (!value || typeof value !== 'object') return false;
	const candidate = value as Partial<ReadPosition>;
	return (
		typeof candidate.indexedAt === 'string' &&
		!Number.isNaN(Date.parse(candidate.indexedAt)) &&
		typeof candidate.uri === 'string'
	);
}

export function inRanges(ranges: ReadRange[], position: ReadPosition): boolean {
	return ranges.some(
		(range) =>
			cmp(position, range.newest) <= 0 && (!range.oldest || cmp(position, range.oldest) >= 0),
	);
}

/** 範囲を加えて、重なりをまとめ、上限を超えたら古い方の2つを1つにする。 */
export function mergeRanges(ranges: ReadRange[], added: ReadRange[] = []): ReadRange[] {
	const sorted = [...ranges, ...added].sort((a, b) => cmp(b.newest, a.newest));
	const merged: ReadRange[] = [];
	for (const range of sorted) {
		const last = merged.at(-1);
		// 新しい順なので、range.newest が last の古い端以上なら重なっている。
		if (last && (!last.oldest || cmp(range.newest, last.oldest) >= 0)) {
			if (last.oldest && (!range.oldest || cmp(range.oldest, last.oldest) < 0))
				last.oldest = range.oldest;
			continue;
		}
		merged.push({ ...range });
	}
	while (merged.length > MAX_READ_RANGES) {
		const oldest = merged.pop()!;
		merged[merged.length - 1].oldest = oldest.oldest;
	}
	return merged;
}

export function parseState(raw: string | null): ReadRangesState | undefined {
	if (!raw) return undefined;
	try {
		const parsed = JSON.parse(raw) as { initialized?: unknown; ranges?: unknown };
		if (parsed.initialized !== true) return { initialized: false, ranges: [] };
		const ranges = Array.isArray(parsed.ranges)
			? parsed.ranges.filter(
					(range): range is ReadRange =>
						isValidPosition(range?.newest) &&
						(range.oldest === null || isValidPosition(range.oldest)),
				)
			: [];
		return { initialized: true, ranges: mergeRanges(ranges) };
	} catch {
		return undefined;
	}
}

/** アカウントごとに分けた単一の既読位置（v2）を、それより前をすべて含む範囲として読む。 */
export function fromWatermark(raw: string | null): ReadRangesState | undefined {
	if (!raw) return undefined;
	try {
		const parsed = JSON.parse(raw) as { initialized?: unknown; seen?: unknown };
		if (parsed.initialized !== true) return undefined;
		return {
			initialized: true,
			ranges: isValidPosition(parsed.seen) ? [{ newest: parsed.seen, oldest: null }] : [],
		};
	} catch {
		return undefined;
	}
}

/** 開いた時点の読んだ範囲を凍結したビュー。未読の印・区切り線・続きの判定に使う。 */
export type ReadRangesView = {
	/** 開いた時点で端末が初期化済みだったか。未初期化なら印も区切りも出さない。 */
	readonly active: boolean;
	/** 開いた時点で読んだ範囲に入っていたか。 */
	isRead(position: ReadPosition): boolean;
	/**
	 * 前回の読み残しの上端（最新の読んだ範囲の古い端）。これより古く、どの範囲にも
	 * 入らない投稿が「前回の続き」。読み残しがなければ undefined。
	 */
	readonly continueBelow: ReadPosition | undefined;
};

export type FeedReadRanges = {
	readonly storageKey: string;
	/** 初めて開いた端末では、表示した先頭より前をすべて読んだものとして始める。 */
	initialize(top?: ReadPosition): void;
	/** 続けて表示した投稿の範囲を加える。範囲は広がるか増えるだけ。 */
	add(ranges: ReadRange[]): void;
	/** 今保存されている範囲で読んだか（凍結しない）。連続して読んだ範囲の判定に使う。 */
	isReadNow(position: ReadPosition): boolean;
	openView(): ReadRangesView;
	/** 以後は保存しない。消したキーを、残った参照から書き戻させないために使う。 */
	dispose(): void;
};

export function createFeedReadRanges(
	storageKey: string,
	legacyKey?: string,
	storage: () => Storage | undefined = () =>
		typeof window === 'undefined' ? undefined : window.localStorage,
): FeedReadRanges {
	let disposed = false;
	let persistFailed = false;

	function read(): ReadRangesState {
		try {
			const store = storage();
			const current = parseState(store?.getItem(storageKey) ?? null);
			if (current) return current;
			// 新しい形式がまだ無ければ、単一の既読位置を引き継ぐ。
			return (
				(legacyKey ? fromWatermark(store?.getItem(legacyKey) ?? null) : undefined) ?? {
					initialized: false,
					ranges: [],
				}
			);
		} catch {
			return { initialized: false, ranges: [] };
		}
	}
	let state = read();

	function persist() {
		if (disposed) return;
		try {
			const store = storage();
			store?.setItem(storageKey, JSON.stringify(state));
			if (legacyKey) store?.removeItem(legacyKey);
			persistFailed = false;
		} catch {
			// 保存できない環境でも、このタブを開いている間はメモリ上で状態を維持する。
			persistFailed = true;
		}
	}
	/** 別タブで広がった範囲を取り込んでから書く。範囲は縮まないので和をとればよい。 */
	function refresh() {
		if (persistFailed) return;
		const stored = read();
		state = {
			initialized: state.initialized || stored.initialized,
			ranges: mergeRanges(stored.ranges, state.ranges),
		};
	}

	return {
		storageKey,
		initialize(top) {
			refresh();
			if (state.initialized) return;
			state = {
				initialized: true,
				ranges: top && isValidPosition(top) ? [{ newest: top, oldest: null }] : [],
			};
			persist();
		},
		add(ranges) {
			const valid = ranges.filter(
				(range) =>
					isValidPosition(range.newest) && (!range.oldest || isValidPosition(range.oldest)),
			);
			if (!valid.length) return;
			refresh();
			if (!state.initialized) return;
			const next = mergeRanges(state.ranges, valid);
			if (JSON.stringify(next) === JSON.stringify(state.ranges)) return;
			state = { ...state, ranges: next };
			persist();
		},
		isReadNow(position) {
			return state.initialized && inRanges(state.ranges, position);
		},
		openView() {
			refresh();
			const active = state.initialized;
			const ranges = state.ranges.map((range) => ({ ...range }));
			const first = ranges[0];
			return {
				active,
				isRead: (position) => active && inRanges(ranges, position),
				continueBelow: active && first?.oldest ? first.oldest : undefined,
			};
		},
		dispose() {
			disposed = true;
		},
	};
}
