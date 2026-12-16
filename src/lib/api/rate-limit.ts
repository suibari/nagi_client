import { ApiRequestError } from './appview';

/**
 * AppView の枠は1分ごとに戻る（1人60回）。応答の Retry-After は PDS のプロキシ越しに読めるとは
 * 限らないので、合計が1分を超える固定の間隔で待つ。
 */
export const RATE_LIMIT_DELAYS_MS = [5_000, 15_000, 45_000];

type Options = {
	/** 待ち始めで true、待ち終わりで false。 */
	onWait?: (waiting: boolean) => void;
	/** false になったら待った後に試さず、最後の失敗を投げる（アカウントの切り替えなど）。 */
	active?: () => boolean;
};

/** 429 のときだけ、間隔を空けて同じ処理を試し直す。ほかの失敗はすぐ投げる。 */
export async function withRateLimitRetry<T>(
	run: () => Promise<T>,
	{ onWait, active = () => true }: Options = {},
): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await run();
		} catch (error) {
			const delay = RATE_LIMIT_DELAYS_MS[attempt];
			if (!(error instanceof ApiRequestError) || error.status !== 429 || delay === undefined)
				throw error;
			onWait?.(true);
			await new Promise((resolve) => setTimeout(resolve, delay));
			onWait?.(false);
			if (!active()) throw error;
		}
	}
}
