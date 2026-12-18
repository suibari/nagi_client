import { getMutes, setMute } from '$lib/api/appview';
import { resumeAfterRateLimit } from '$lib/api/rate-limit';
import { showWaiting } from '$lib/api/rate-limit-notice.svelte';
import type {
	ActorView,
	ContentMuteType,
	EmojiView,
	MutedContentView,
	MuteSubjectType,
} from '$lib/api/types';
import { normalizeTag } from '$lib/tags';
import { loadHiddenEmojiCache, saveHiddenEmojiCache } from './hiddenEmojiCache';
import { muteSession, type MuteSession } from './session-scope';

/**
 * 自分のミュート一覧。除外そのものは AppView が SQL でやるので、ここでフィードを絞ることは
 * しない（Feed は画面ごとに作り直されて再取得するし、クライアントで絞るとミュート非適用の
 * プロフィールフィードまで巻き込む）。この状態はボタンの ON/OFF 表示と設定画面の一覧が用途。
 * ミュートは非公開情報なので、この集合を他人に見せる経路を作らないこと。
 */
class Mutes {
	actors = $state<ActorView[]>([]);
	/** # を除いた小文字のタグ。AppView 側の正規形と同じ。 */
	tags = $state<string[]>([]);
	loaded = $state(false);
	/** 進行中の切り替え（連打防止とスピナー表示用）。値は subject。 */
	pending = $state<string[]>([]);
	/** 保存に成功するたびに進む。キャッシュ済みのフィードを捨てる合図に使う。 */
	version = $state(0);
	/**
	 * ミュートした投稿・リアクション・絵文字（通報時のミュート、MOD-06）。
	 * 投稿とリアクションの除外は AppView が行い、ここは設定画面の一覧と、絵文字の手元の
	 * 除外（$lib/emoji/hiddenEmoji）に使う。
	 */
	contents = $state<MutedContentView[]>([]);
	/** 一覧が届くまで使う端末の控え。届いたら一覧の内容で置き換える。 */
	#cachedEmojis = $state<string[]>([]);
	#pendingEmojiMutes = $state<string[]>([]);
	#owner: MuteSession | null = null;
	#loadRequest = 0;
	#loadedEmojis = $derived(
		this.contents.flatMap((item) => (item.subjectType === 'emoji' ? [item.subject] : [])),
	);
	#contentChanges?: Map<string, MutedContentView | null>;
	hiddenEmojis = $derived([
		...new Set([
			...(this.loaded ? [] : this.#cachedEmojis),
			...this.#loadedEmojis,
			...this.#pendingEmojiMutes,
		]),
	]);

	constructor() {
		muteSession.subscribe((owner) => {
			this.#owner = owner;
			this.clear();
			if (owner) this.#cachedEmojis = loadHiddenEmojiCache(owner.did);
		});
	}

	hasActor(did: string) {
		return this.actors.some((actor) => actor.did === did);
	}
	hasTag(tag: string) {
		return this.tags.includes(normalizeTag(tag));
	}
	/**
	 * AppView が絞った結果を待つ間だけ、公開の結果から仮に隠す（PROFILE-07）。
	 * 一覧を読めていなければ何も隠さない。
	 */
	hidesProvisionally(did: string, tags: readonly string[] = []) {
		return this.hasActor(did) || tags.some((tag) => this.hasTag(tag));
	}
	hidesEmoji(uri: string) {
		return this.hiddenEmojis.includes(uri);
	}
	isPending(subject: string) {
		return this.pending.includes(subject);
	}

	/** サインイン後に1回だけ読む。未ログインなら空のままにする。 */
	async load() {
		const owner = this.#owner;
		if (!owner) return;
		const request = ++this.#loadRequest;
		// 一覧の応答には、取得中に完了した書き込みがまだ含まれない場合がある。
		const contentChanges = new Map<string, MutedContentView | null>();
		this.#contentChanges = contentChanges;
		try {
			const view = await resumeAfterRateLimit(() => getMutes({ retryRateLimit: false }), {
				onWaiting: showWaiting(),
				active: () => request === this.#loadRequest,
			});
			if (request !== this.#loadRequest) return;
			// 一覧の欠けで、仮の除外を使う画面ごと落とさない。
			this.actors = view.actors ?? [];
			this.tags = view.tags ?? [];
			const contents = (view.contents ?? []).filter(
				(item) => !contentChanges.has(this.#contentKey(item)),
			);
			for (const item of contentChanges.values()) {
				if (item) contents.push(item);
			}
			this.contents = contents;
			this.loaded = true;
			this.#saveEmojiCache(owner);
		} catch {
			// 取得できなくてもサーバ側のフィルタは効くので、閲覧自体は止めない。
			if (request === this.#loadRequest) this.loaded = false;
		} finally {
			if (this.#contentChanges === contentChanges) this.#contentChanges = undefined;
		}
	}

	/**
	 * 通報が届いたあとに、対象をミュートとして保存する（MOD-06）。保存先はミュートに従い、
	 * 自分のPDSへ移した人は PDS に書く。保存できたら一覧を読み直し、フィードを取り直す。
	 */
	async muteContent(subjectType: ContentMuteType, subject: string) {
		const owner = this.#requireOwner();
		await setMute(subjectType, subject, true);
		if (owner !== this.#owner) return;
		this.version += 1;
		await this.load();
	}

	/** 絵文字ミュート（EMOJI-07）。すぐに表示から除き、保存に失敗したら戻して投げる。 */
	async muteEmoji(emoji: EmojiView) {
		const owner = this.#requireOwner();
		if (this.hidesEmoji(emoji.uri)) return;
		const item: MutedContentView = {
			subjectType: 'emoji',
			subject: emoji.uri,
			emoji,
			createdAt: new Date().toISOString(),
		};
		this.#pendingEmojiMutes = [...this.#pendingEmojiMutes, emoji.uri];
		try {
			await setMute('emoji', emoji.uri, true);
			if (owner !== this.#owner) return;
			const key = this.#contentKey(item);
			this.contents = [...this.contents.filter((value) => this.#contentKey(value) !== key), item];
			this.#contentChanges?.set(key, item);
			this.version += 1;
			this.#saveEmojiCache(owner);
		} finally {
			if (owner === this.#owner)
				this.#pendingEmojiMutes = this.#pendingEmojiMutes.filter((uri) => uri !== emoji.uri);
		}
	}

	/** 投稿・リアクション・絵文字のミュートを解除する。失敗したら一覧を戻す。 */
	async unmuteContent(item: MutedContentView) {
		const owner = this.#requireOwner();
		const key = this.#contentKey(item);
		this.contents = this.contents.filter((value) => this.#contentKey(value) !== key);
		try {
			await setMute(item.subjectType, item.subject, false);
			if (owner !== this.#owner) return;
			this.contents = this.contents.filter((value) => this.#contentKey(value) !== key);
			this.#contentChanges?.set(key, null);
			if (item.subjectType === 'emoji')
				this.#cachedEmojis = this.#cachedEmojis.filter((uri) => uri !== item.subject);
			this.version += 1;
			this.#saveEmojiCache(owner);
		} catch (error) {
			if (owner === this.#owner && !this.contents.some((value) => this.#contentKey(value) === key))
				this.contents = [...this.contents, item];
			throw error;
		}
	}

	#contentKey(item: MutedContentView) {
		return `${item.subjectType}:${item.subject}`;
	}

	#saveEmojiCache(owner: MuteSession) {
		// 一覧が届く前にミュートしたときは、控えを落とさずに足す。
		const listed = this.loaded
			? this.#loadedEmojis
			: [...new Set([...this.#cachedEmojis, ...this.#loadedEmojis])];
		this.#cachedEmojis = listed;
		saveHiddenEmojiCache(owner.did, listed);
	}

	clear() {
		this.#loadRequest++;
		this.#contentChanges = undefined;
		this.#cachedEmojis = [];
		this.#pendingEmojiMutes = [];
		this.contents = [];
		this.actors = [];
		this.tags = [];
		this.pending = [];
		this.loaded = false;
	}

	#requireOwner(): MuteSession {
		if (!this.#owner) throw new Error('Authentication required');
		return this.#owner;
	}

	/** 楽観的に反映してから API を呼び、失敗したら巻き戻す。 */
	async toggleActor(actor: ActorView, muted = !this.hasActor(actor.did)) {
		const owner = this.#requireOwner();
		const previous = this.actors;
		this.actors = muted
			? [...this.actors.filter((a) => a.did !== actor.did), actor]
			: this.actors.filter((a) => a.did !== actor.did);
		await this.#commit(owner, 'actor', actor.did, muted, () => {
			this.actors = previous;
		});
	}

	async toggleTag(raw: string, muted = !this.hasTag(raw)) {
		const tag = normalizeTag(raw);
		if (!tag) return;
		const owner = this.#requireOwner();
		const previous = this.tags;
		const rest = this.tags.filter((t) => t !== tag);
		this.tags = muted ? [...rest, tag].sort() : rest;
		await this.#commit(owner, 'tag', tag, muted, () => {
			this.tags = previous;
		});
	}

	async #commit(
		owner: MuteSession,
		subjectType: MuteSubjectType,
		subject: string,
		muted: boolean,
		rollback: () => void,
	) {
		this.pending = [...this.pending, subject];
		try {
			await setMute(subjectType, subject, muted);
			if (owner === this.#owner) this.version += 1;
		} catch (error) {
			if (owner === this.#owner) rollback();
			throw error;
		} finally {
			if (owner === this.#owner) {
				this.pending = this.pending.filter((value) => value !== subject);
			}
		}
	}
}

export const mutes = new Mutes();

/**
 * ミュートした相手が登録した絵文字を候補から除く（PROFILE-05）。絵文字の検索は打鍵ごとの
 * 応答のために認証なしで呼ぶので、AppView ではなく手元のミュート一覧で除く。
 */
export function withoutMutedEmojis<T extends { did: string; uri?: string }>(emojis: T[]): T[] {
	// 通報して自分にだけ見えなくした絵文字（MOD-06）も同じく候補から除く。
	return mutes.actors.length || mutes.hiddenEmojis.length
		? emojis.filter(
				(emoji) => !mutes.hasActor(emoji.did) && !(emoji.uri && mutes.hidesEmoji(emoji.uri)),
			)
		: emojis;
}
