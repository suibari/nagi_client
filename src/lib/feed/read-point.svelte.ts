import { isNewerPosition, type ReadPosition } from '$lib/unread/watermark.svelte';

/**
 * フィードの「最新の既読の1点」（FEED-13）。境目からつながって見た投稿のうち一番新しいもの。
 * 境目より下の未読や、つながらずに見た投稿は記録しない。
 */
export type ReadPointState = { initialized: boolean; seen?: ReadPosition };

export function isValidPosition(value: unknown): value is ReadPosition {
	if (!value || typeof value !== 'object') return false;
	const candidate = value as Partial<ReadPosition>;
	return (
		typeof candidate.indexedAt === 'string' &&
		!Number.isNaN(Date.parse(candidate.indexedAt)) &&
		typeof candidate.uri === 'string'
	);
}

const atOrBefore = (position: ReadPosition, point: ReadPosition) =>
	!isNewerPosition(position, point);

/** `{ initialized, seen }` の形（v4、および範囲より前の v2）を読む。 */
export function parsePoint(raw: string | null): ReadPointState | undefined {
	if (!raw) return undefined;
	try {
		const parsed = JSON.parse(raw) as { initialized?: unknown; seen?: unknown };
		if (parsed.initialized !== true) return { initialized: false };
		return isValidPosition(parsed.seen)
			? { initialized: true, seen: parsed.seen }
			: { initialized: true };
	} catch {
		return undefined;
	}
}

/** 読んだ範囲（v3）を、一番新しい範囲の新しい端を1点として読む。下の読み残しは引き継がない。 */
export function fromRanges(raw: string | null): ReadPointState | undefined {
	if (!raw) return undefined;
	try {
		const parsed = JSON.parse(raw) as { initialized?: unknown; ranges?: unknown };
		if (parsed.initialized !== true) return undefined;
		const newest = Array.isArray(parsed.ranges)
			? parsed.ranges
					.map((range) => (range as { newest?: unknown } | null)?.newest)
					.filter(isValidPosition)
					.reduce<ReadPosition | undefined>(
						(best, position) => (!best || isNewerPosition(position, best) ? position : best),
						undefined,
					)
			: undefined;
		return newest ? { initialized: true, seen: newest } : { initialized: true };
	} catch {
		return undefined;
	}
}

/** 開いた時点の1点を凍結したビュー。未読・区切り線・前回の続きの判定に使う。 */
export type ReadPointView = {
	/** 開いた時点で端末が初期化済みだったか。未初期化なら線もボタンも出さない。 */
	readonly active: boolean;
	/** 開いた時点の最新の既読。 */
	readonly baseline: ReadPosition | undefined;
	/** 開いた時点で既読だったか（1点以前か）。 */
	isRead(position: ReadPosition): boolean;
};

export type FeedReadPoint = {
	readonly storageKey: string;
	/** 初めて開いた端末では、表示した先頭より前をすべて読んだものとして始める。 */
	initialize(top?: ReadPosition): void;
	/** 今の1点（凍結しない）。境目からつながって読んだかの判定に使う。 */
	readonly current: ReadPosition | undefined;
	/** 1点を進める。前にしか進まない。 */
	advance(position: ReadPosition): void;
	openView(): ReadPointView;
	/** 以後は保存しない。消したキーを、残った参照から書き戻させないために使う。 */
	dispose(): void;
};

/**
 * legacyKeys は新しい形式が無いときに引き継ぐ以前の形式。`ranges` は読んだ範囲（v3）、
 * `point` は範囲より前の単一の既読位置（v2）。引き継いだら消す。
 */
export function createFeedReadPoint(
	storageKey: string,
	legacyKeys: { ranges?: string; point?: string } = {},
	storage: () => Storage | undefined = () =>
		typeof window === 'undefined' ? undefined : window.localStorage,
): FeedReadPoint {
	let disposed = false;
	let persistFailed = false;

	function read(): ReadPointState {
		try {
			const store = storage();
			const at = (key?: string) => (key ? (store?.getItem(key) ?? null) : null);
			return (
				parsePoint(at(storageKey)) ??
				fromRanges(at(legacyKeys.ranges)) ??
				parsePoint(at(legacyKeys.point)) ?? { initialized: false }
			);
		} catch {
			return { initialized: false };
		}
	}
	let state = read();

	function persist() {
		if (disposed) return;
		try {
			const store = storage();
			store?.setItem(storageKey, JSON.stringify(state));
			for (const key of [legacyKeys.ranges, legacyKeys.point]) if (key) store?.removeItem(key);
			persistFailed = false;
		} catch {
			// 保存できない環境でも、このタブを開いている間はメモリ上で状態を維持する。
			persistFailed = true;
		}
	}
	/** 別タブで進んだ1点を取り込む。1点は前にしか進まないので新しい方をとる。 */
	function refresh() {
		if (persistFailed) return;
		const stored = read();
		const seen =
			stored.seen && (!state.seen || isNewerPosition(stored.seen, state.seen))
				? stored.seen
				: state.seen;
		state = { initialized: state.initialized || stored.initialized, seen };
	}

	return {
		storageKey,
		initialize(top) {
			refresh();
			if (state.initialized) return;
			state = { initialized: true, seen: top && isValidPosition(top) ? top : undefined };
			persist();
		},
		get current() {
			return state.initialized ? state.seen : undefined;
		},
		advance(position) {
			if (!isValidPosition(position)) return;
			refresh();
			if (!state.initialized) return;
			if (state.seen && !isNewerPosition(position, state.seen)) return;
			state = { initialized: true, seen: { indexedAt: position.indexedAt, uri: position.uri } };
			persist();
		},
		openView() {
			refresh();
			const active = state.initialized;
			const baseline = state.seen;
			return {
				active,
				baseline,
				isRead: (position) => active && Boolean(baseline && atOrBefore(position, baseline)),
			};
		},
		dispose() {
			disposed = true;
		},
	};
}
