import { ApiRequestError, getNewsSubmissionPreview, requestNewsReview } from '$lib/api/appview';
import type { NewsSubmissionPreview, StrongRef } from '$lib/api/types';
import { createNewsRecord, deleteOwnNews } from '$lib/atproto/records';
import { m } from '$lib/i18n/i18n.svelte';

export type NewsPickFailure = 'duplicate' | 'limit' | 'permission' | 'preview' | 'submit';

/** 追加済みの記事のエラーに AppView が添える既存ニュース。古い AppView や隠されたニュースでは無い。 */
export function existingNewsRef(error: unknown): StrongRef | undefined {
	if (!(error instanceof ApiRequestError) || error.code !== 'duplicate_news') return;
	const existing = error.body.existing as Partial<StrongRef> | undefined;
	return typeof existing?.uri === 'string' && typeof existing.cid === 'string'
		? { uri: existing.uri, cid: existing.cid }
		: undefined;
}

export function newsPickFailure(error: unknown, fallback: 'preview' | 'submit'): NewsPickFailure {
	if (error instanceof ApiRequestError && error.code === 'duplicate_news') return 'duplicate';
	if (error instanceof ApiRequestError && error.code === 'news_daily_limit') return 'limit';
	const message = error instanceof Error ? error.message : '';
	if (
		(error instanceof ApiRequestError && (error.status === 401 || error.status === 403)) ||
		/scope|permission/i.test(message)
	)
		return 'permission';
	return fallback;
}

export function newsPickFailureMessage(failure: NewsPickFailure) {
	return failure === 'duplicate'
		? m.newsDuplicate()
		: failure === 'limit'
			? m.newsDailyLimit()
			: failure === 'permission'
				? m.newsPermissionRequired()
				: failure === 'preview'
					? m.newsPreviewFailed()
					: m.newsPickSubmitFailed();
}

export class NewsPickError extends Error {
	constructor(public readonly failure: NewsPickFailure) {
		super(newsPickFailureMessage(failure));
		this.name = 'NewsPickError';
	}
}

/**
 * 投稿欄のリンクカード1枚を「ニュースとして追加」して引用にする状態（NEWS-06〜08）。
 *
 * レコードは送信時（resolve）まで作らない。作ったレコードと受付済みの参照は、
 * 同じ URL で送り直したときに作り直さないよう保持する。
 */
export class NewsPick {
	/** ニュースにしているリンクカードの URL。 */
	url = $state<string>();
	pending = $state(false);
	preview = $state<NewsSubmissionPreview>();
	failure = $state<NewsPickFailure>();
	/** 受付済み、または追加済みで引用できるニュース。 */
	#accepted = $state<{ url: string; ref: StrongRef }>();
	/** 作ったが受付に至っていない自分のレコード。 */
	#created = $state<{ url: string; ref: StrongRef }>();
	#generation = 0;

	get active(): boolean {
		return Boolean(this.url);
	}

	get ready(): boolean {
		return Boolean(
			this.url &&
			!this.pending &&
			(this.preview || this.#accepted?.url === this.url || this.#created?.url === this.url),
		);
	}

	get error(): string {
		return this.failure ? newsPickFailureMessage(this.failure) : '';
	}

	async enable(url: string) {
		const generation = ++this.#generation;
		this.url = url;
		this.failure = undefined;
		this.preview = undefined;
		if (this.#accepted?.url === url || this.#created?.url === url) {
			this.pending = false;
			return;
		}
		this.pending = true;
		try {
			const preview = await getNewsSubmissionPreview(url);
			if (generation !== this.#generation) return;
			this.preview = preview;
		} catch (error) {
			if (generation !== this.#generation) return;
			const existing = existingNewsRef(error);
			if (existing) this.#accepted = { url, ref: existing };
			else this.#fail(newsPickFailure(error, 'preview'));
		} finally {
			if (generation === this.#generation) this.pending = false;
		}
	}

	/** 切り替えをオフにする。作りかけのレコードは送信時か clear で片付ける。 */
	disable() {
		this.#generation++;
		this.url = undefined;
		this.pending = false;
		this.preview = undefined;
	}

	/**
	 * 送信時に引用先のニュースを確定する。必要ならレコードを作って受付へ出す。
	 * 失敗したら切り替えをオフに戻して NewsPickError を投げる。
	 */
	async resolve(): Promise<StrongRef> {
		const url = this.url;
		if (!url) throw new NewsPickError('submit');
		if (this.#accepted?.url === url) return this.#accepted.ref;
		try {
			let created = this.#created?.url === url ? this.#created.ref : undefined;
			if (!created) {
				if (!this.preview) throw new NewsPickError('submit');
				await this.discardCreated();
				const result = await createNewsRecord(this.preview);
				created = { uri: result.data.uri, cid: result.data.cid };
				this.#created = { url, ref: created };
			}
			try {
				await requestNewsReview(created);
			} catch (error) {
				const existing = existingNewsRef(error);
				if (!existing) throw error;
				await this.discardCreated();
				this.#accepted = { url, ref: existing };
				return existing;
			}
			this.#created = undefined;
			this.#accepted = { url, ref: created };
			return created;
		} catch (error) {
			const failure =
				error instanceof NewsPickError ? error.failure : newsPickFailure(error, 'submit');
			// 追加済みで既存ニュースが分からないなら、作ったレコードは使い道が無い。
			if (failure === 'duplicate') await this.discardCreated();
			this.#fail(failure);
			throw new NewsPickError(failure);
		}
	}

	/** 受付に至らなかった自分のレコードを消す。失敗しても投稿は止めない。 */
	async discardCreated() {
		const created = this.#created;
		this.#created = undefined;
		if (created) await deleteOwnNews(created.ref.uri, created.ref.cid).catch(() => undefined);
	}

	/** 投稿欄を空にするとき。受付済みのニュースは掲載されたまま残る。 */
	clear() {
		this.disable();
		this.failure = undefined;
		this.#accepted = undefined;
		void this.discardCreated();
	}

	dismissError() {
		this.failure = undefined;
	}

	#fail(failure: NewsPickFailure) {
		this.#generation++;
		this.url = undefined;
		this.pending = false;
		this.preview = undefined;
		this.failure = failure;
	}
}
