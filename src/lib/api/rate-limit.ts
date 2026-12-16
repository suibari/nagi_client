/** 待ち時間を読めない429で待つ長さ（API-29）。AppView の枠は1分ごとに戻る。 */
export const DEFAULT_WAIT_MS = 30_000;
/** これより長く待つよう言われたら、自動では待たない。 */
export const MAX_WAIT_MS = 60_000;
/** 同時に断られた取得が、同じ瞬間に送り直さないためのばらつき。 */
export const JITTER_MS = 5_000;

/** `Retry-After`（秒数か日時）をミリ秒にする。無い・読めないときは undefined。 */
export function parseRetryAfter(headers: Headers, now = Date.now()): number | undefined {
	const value = headers.get('retry-after')?.trim();
	if (!value) return undefined;
	if (/^\d+$/.test(value)) return Number(value) * 1_000;
	const at = Date.parse(value);
	return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

/**
 * AppView の429の待ち時間。ヘッダーが読めない経路（PDS の中継など）では、本文の
 * `retryAfterSeconds` を使う。どちらも無ければ undefined。
 */
export function readRetryAfter(
	headers: Headers,
	body: Record<string, unknown>,
): number | undefined {
	const header = parseRetryAfter(headers);
	if (header !== undefined) return header;
	const seconds = body.retryAfterSeconds;
	return typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0
		? seconds * 1_000
		: undefined;
}

/** 429を表すエラー。通信先ごとにクラスが違うので、形で見分ける。 */
type RateLimited = Error & { status: 429; retryAfterMs?: number };

export function isRateLimited(error: unknown): error is RateLimited {
	return error instanceof Error && 'status' in error && error.status === 429;
}

/** 送り直すまでの待ち時間。自動で待つべきでないエラーなら undefined。 */
export function rateLimitWait(error: unknown, random = Math.random): number | undefined {
	if (!isRateLimited(error)) return undefined;
	const wait = error.retryAfterMs ?? DEFAULT_WAIT_MS;
	return wait > MAX_WAIT_MS ? undefined : wait + Math.round(random() * JITTER_MS);
}

export function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) return reject(signal.reason);
		const abort = () => {
			clearTimeout(timer);
			reject(signal?.reason);
		};
		const timer = setTimeout(() => {
			signal?.removeEventListener('abort', abort);
			resolve();
		}, ms);
		signal?.addEventListener('abort', abort, { once: true });
	});
}

/**
 * 何回もの通信からなる処理の1回分を、429なら待って同じところからやり直す（PROFILE-20）。
 * 待っても進まないときと、待つ間に中止されたときは、元のエラーを投げる。
 */
export async function resumeAfterRateLimit<T>(
	step: () => Promise<T>,
	{
		maxWaits = 3,
		onWaiting,
		active = () => true,
	}: {
		maxWaits?: number;
		onWaiting?: (waiting: boolean) => void;
		active?: () => boolean;
	} = {},
): Promise<T> {
	for (let waits = 0; ; waits++) {
		try {
			return await step();
		} catch (error) {
			const wait = waits < maxWaits ? rateLimitWait(error) : undefined;
			if (wait === undefined || !active()) throw error;
			onWaiting?.(true);
			try {
				await sleep(wait);
			} finally {
				onWaiting?.(false);
			}
			if (!active()) throw error;
		}
	}
}
