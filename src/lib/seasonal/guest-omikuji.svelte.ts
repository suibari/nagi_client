import { ApiRequestError, drawGuestOmikuji } from '$lib/api/appview';
import { isRateLimited } from '$lib/api/rate-limit';
import type { OmikujiPaperView } from '$lib/api/types';
import { isHatsunagiMenuSeason } from './calendar';

/** ゲストのおみくじ（SEASON-29）。紙は端末にだけ置き、サーバーは解説を渡すあいだしか持たない。 */
const DEVICE_TOKEN_KEY = 'nagi.guest-omikuji.device.v1';
const PAPER_KEY = 'nagi.guest-omikuji.paper.v1';

export const GUEST_OMIKUJI_POLL_MS = 4_000;
/** 解説は1枚ずつ書かれ、混雑時は順番待ちになる。これを過ぎたら自動では聞き直さない。 */
export const GUEST_OMIKUJI_POLL_LIMIT_MS = 10 * 60_000;
/** 書けなかった紙をサーバーが書き直すようになるまでの時間。 */
export const GUEST_OMIKUJI_RETRY_MS = 10 * 60_000;
/** 待ち時間の無い429で待つ長さ。 */
const RATE_LIMIT_WAIT_MS = 30_000;

type StoredPaper = { paper: OmikujiPaperView; failedAt?: number };

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

export function isOmikujiPaper(value: unknown): value is OmikujiPaperView {
	return (
		isRecord(value) &&
		typeof value.year === 'number' &&
		typeof value.title === 'string' &&
		value.title !== '' &&
		Array.isArray(value.items) &&
		value.items.every(
			(item: unknown) =>
				isRecord(item) &&
				typeof item.key === 'string' &&
				typeof item.labelJa === 'string' &&
				typeof item.labelEn === 'string',
		) &&
		(value.commentStatus === 'writing' ||
			value.commentStatus === 'ready' ||
			value.commentStatus === 'failed')
	);
}

const isClosed = (error: unknown) => error instanceof ApiRequestError && error.code === 'Closed';

function randomToken(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
}

export class GuestOmikuji {
	paper = $state<OmikujiPaperView>();
	/** 解説が書かれるのを待っている（聞き直している）か。 */
	waiting = $state(false);
	/** 解説をもう受け取れない（期間が終わった）。 */
	closed = $state(false);
	/** 紙を端末に保存できたか。 */
	saved = $state(false);
	/** 書けなかった解説を頼み直せる時刻。 */
	retryAt = $state(0);

	#token: string | undefined;
	#version = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;

	/** 画面に出す紙。聞き直していないあいだは「書いています」と出さない。 */
	get shown(): OmikujiPaperView | undefined {
		if (!this.paper || this.paper.commentStatus === 'ready') return this.paper;
		return { ...this.paper, commentStatus: this.waiting ? 'writing' : 'failed' };
	}

	/** 端末の紙を読み、解説がまだなら待つのを再開する。 */
	open(year: number) {
		this.close();
		this.closed = !isHatsunagiMenuSeason();
		const stored = this.#read(year);
		this.paper = stored?.paper;
		this.saved = Boolean(stored);
		this.retryAt = stored?.failedAt ? stored.failedAt + GUEST_OMIKUJI_RETRY_MS : 0;
		if (this.paper?.commentStatus === 'writing' && !this.closed) this.waitForComment();
	}

	/** 聞き直しを止め、画面の紙を片付ける。端末の紙は残す。 */
	close() {
		this.#version++;
		clearTimeout(this.#timer);
		this.waiting = false;
		this.paper = undefined;
	}

	/** 引く。紙は端末に保存して返すだけで、画面へは演出のあとに reveal で出す。 */
	async draw(): Promise<OmikujiPaperView> {
		const paper = await this.#request();
		this.#write(paper);
		return paper;
	}

	reveal(paper: OmikujiPaperView) {
		this.paper = paper;
		if (paper.commentStatus === 'writing') this.waitForComment();
	}

	/** 解説を聞き直す。immediate は、利用者が頼み直したときにすぐ1回目を送る。 */
	waitForComment(immediate = false) {
		if (this.waiting || !this.paper || this.paper.commentStatus === 'ready') return;
		this.waiting = true;
		const version = ++this.#version;
		this.#schedule(version, Date.now() + GUEST_OMIKUJI_POLL_LIMIT_MS, immediate ? 0 : undefined);
	}

	#schedule(version: number, deadline: number, wait = GUEST_OMIKUJI_POLL_MS) {
		if (Date.now() + wait > deadline) {
			this.waiting = false;
			return;
		}
		this.#timer = setTimeout(() => void this.#poll(version, deadline), wait);
	}

	async #poll(version: number, deadline: number) {
		try {
			const paper = await this.#request();
			if (version !== this.#version) return;
			this.#write(paper);
			this.paper = paper;
			if (paper.commentStatus !== 'writing') {
				this.waiting = false;
				return;
			}
			this.#schedule(version, deadline);
		} catch (error) {
			if (version !== this.#version) return;
			if (isClosed(error)) {
				this.closed = true;
				this.waiting = false;
				return;
			}
			// 紙はもう手元にあるので、通信の失敗では画面を止めず、期限まで聞き直す。
			this.#schedule(
				version,
				deadline,
				isRateLimited(error)
					? Math.max(error.retryAfterMs ?? RATE_LIMIT_WAIT_MS, GUEST_OMIKUJI_POLL_MS)
					: undefined,
			);
		}
	}

	async #request(): Promise<OmikujiPaperView> {
		const { paper } = await drawGuestOmikuji(this.#deviceToken());
		if (!isOmikujiPaper(paper)) throw new Error('Unexpected guest omikuji response');
		return paper;
	}

	#deviceToken(): string {
		if (this.#token) return this.#token;
		try {
			const stored = localStorage.getItem(DEVICE_TOKEN_KEY);
			if (stored && /^[0-9a-f]{64}$/.test(stored)) return (this.#token = stored);
		} catch {
			// 保存できない端末でも、開いているあいだは同じ紙で聞き直せるよう手元に持つ。
		}
		this.#token = randomToken();
		try {
			localStorage.setItem(DEVICE_TOKEN_KEY, this.#token);
		} catch {
			// 上と同じ。
		}
		return this.#token;
	}

	#read(year: number): StoredPaper | undefined {
		try {
			const value: unknown = JSON.parse(localStorage.getItem(PAPER_KEY) ?? 'null');
			if (!isRecord(value) || !isOmikujiPaper(value.paper) || value.paper.year !== year) return;
			return {
				paper: value.paper,
				...(typeof value.failedAt === 'number' ? { failedAt: value.failedAt } : {}),
			};
		} catch {
			return;
		}
	}

	#write(paper: OmikujiPaperView) {
		const failedAt = paper.commentStatus === 'failed' ? Date.now() : undefined;
		this.retryAt = failedAt ? failedAt + GUEST_OMIKUJI_RETRY_MS : 0;
		try {
			localStorage.setItem(PAPER_KEY, JSON.stringify({ paper, failedAt } satisfies StoredPaper));
			this.saved = true;
		} catch {
			this.saved = false;
		}
	}
}

/** 全データ削除で、この端末のゲストの紙と端末トークンを消す。 */
export function clearGuestOmikuji() {
	try {
		localStorage.removeItem(PAPER_KEY);
		localStorage.removeItem(DEVICE_TOKEN_KEY);
	} catch {
		// 消せない端末でもアカウント削除自体は完了している。
	}
}
