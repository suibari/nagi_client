import { getMutes, setMute } from '$lib/api/appview';
import type { ActorView, MuteSubjectType } from '$lib/api/types';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { normalizeTag } from '$lib/tags';

class Mutes {
	actors = $state<ActorView[]>([]);
	/** # を除いた小文字のタグ。AppView 側の正規形と同じ。 */
	tags = $state<string[]>([]);
	loaded = $state(false);
	/** 進行中の切り替え（連打防止とスピナー表示用）。値は subject。 */
	pending = $state<string[]>([]);
	/** 保存に成功するたびに進む。キャッシュ済みのフィードを捨てる合図に使う。 */
	version = $state(0);
	#owner: OAuthSession | null = null;
	#sessionVersion = 0;
	#loadRequest = 0;

	constructor() {
		session.subscribe((owner) => {
			if (this.#owner === owner) return;
			this.#owner = owner;
			this.#sessionVersion++;
			this.#loadRequest++;
			this.actors = [];
			this.tags = [];
			this.pending = [];
			this.loaded = false;
		});
	}

	hasActor(did: string) {
		return this.actors.some((actor) => actor.did === did);
	}
	hasTag(tag: string) {
		return this.tags.includes(normalizeTag(tag));
	}
	/**
	 * AppView が絞った結果を待つ間だけ、公開の結果から仮に隠す（PROFILE-05）。
	 * 一覧を読めていなければ何も隠さない。
	 */
	hidesProvisionally(did: string, tags: readonly string[] = []) {
		return this.hasActor(did) || tags.some((tag) => this.hasTag(tag));
	}
	isPending(subject: string) {
		return this.pending.includes(subject);
	}

	/** サインイン後に1回だけ読む。未ログインなら空のままにする。 */
	async load() {
		if (!this.#owner) return;
		const request = ++this.#loadRequest;
		try {
			const view = await getMutes();
			if (request !== this.#loadRequest) return;
			// 一覧の欠けで、仮の除外を使う画面ごと落とさない。
			this.actors = view.actors ?? [];
			this.tags = view.tags ?? [];
			this.loaded = true;
		} catch {
			if (request === this.#loadRequest) this.loaded = false;
		}
	}

	/** 楽観的に反映してから API を呼び、失敗したら巻き戻す。 */
	async toggleActor(actor: ActorView, muted = !this.hasActor(actor.did)) {
		if (!this.#owner) throw new Error('Authentication required');
		const previous = this.actors;
		this.actors = muted
			? [...this.actors.filter((a) => a.did !== actor.did), actor]
			: this.actors.filter((a) => a.did !== actor.did);
		await this.#commit('actor', actor.did, muted, () => {
			this.actors = previous;
		});
	}

	async toggleTag(raw: string, muted = !this.hasTag(raw)) {
		const tag = normalizeTag(raw);
		if (!tag) return;
		if (!this.#owner) throw new Error('Authentication required');
		const previous = this.tags;
		const rest = this.tags.filter((t) => t !== tag);
		this.tags = muted ? [...rest, tag].sort() : rest;
		await this.#commit('tag', tag, muted, () => {
			this.tags = previous;
		});
	}

	async #commit(
		subjectType: MuteSubjectType,
		subject: string,
		muted: boolean,
		rollback: () => void,
	) {
		const version = this.#sessionVersion;
		this.pending = [...this.pending, subject];
		try {
			await setMute(subjectType, subject, muted);
			if (this.#sessionVersion === version) this.version += 1;
		} catch (error) {
			if (this.#sessionVersion === version) rollback();
			throw error;
		} finally {
			if (this.#sessionVersion === version) {
				this.pending = this.pending.filter((value) => value !== subject);
			}
		}
	}
}

export const mutes = new Mutes();
