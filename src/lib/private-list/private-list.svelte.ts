import { get } from 'svelte/store';
import { getPrivateList, setPrivateListMember } from '$lib/api/appview';
import { resumeAfterRateLimit } from '$lib/api/rate-limit';
import { showWaiting } from '$lib/api/rate-limit-notice.svelte';
import type { ActorView } from '$lib/api/types';
import { session } from '$lib/oauth/session.svelte';

/**
 * 本人のホームリスト。非公開情報なので、プロフィールなどの公開レスポンスには混ぜず、
 * 認証必須の専用 API からだけ読み込む。
 */
class PrivateList {
	members = $state<ActorView[]>([]);
	limit = $state(200);
	loaded = $state(false);
	pending = $state<string[]>([]);
	/** 最後の読み込みの失敗。権限不足と一時的な失敗を呼び出し側で分けるために残す。 */
	loadError = $state<unknown>();
	/** 追加・解除に成功するたびに進む。キャッシュ済みのホームを捨てる合図に使う。 */
	version = $state(0);
	#owner: string | undefined;
	#loadRequest = 0;
	/** 読み込み中に追加・解除があったかを見る。応答がその前の一覧かもしれないため。 */
	#changes = 0;

	has(did: string) {
		return this.members.some((member) => member.did === did);
	}
	isPending(did: string) {
		return this.pending.includes(did);
	}

	/** onWait は、混雑（429）で待っているあいだの表示用。省くと共通の案内を出す。 */
	async load(onWait?: (waiting: boolean) => void) {
		const current = get(session);
		if (!current) {
			this.clear();
			return;
		}
		const ownerDid = current.did;
		const request = ++this.#loadRequest;
		if (this.#owner !== ownerDid) {
			// アカウント切替直後に前の利用者の一覧を一瞬でも描画しない。
			this.members = [];
			this.pending = [];
			this.loaded = false;
			this.#owner = ownerDid;
		}
		this.loadError = undefined;
		const changes = this.#changes;
		const isCurrent = () => request === this.#loadRequest && get(session)?.did === ownerDid;
		try {
			const view = await resumeAfterRateLimit(() => getPrivateList({ retryRateLimit: false }), {
				onWaiting: onWait ?? showWaiting(),
				active: isCurrent,
			});
			if (!isCurrent()) return;
			if (this.loaded && changes !== this.#changes) return;
			// 吹き出しごとに has() で引くので、想定外の応答でも配列以外を入れない（描画ごと止まる）。
			this.members = Array.isArray(view.members) ? view.members : [];
			this.limit = view.limit ?? this.limit;
			this.loaded = true;
		} catch (error) {
			// 読めていた一覧は残す（PROFILE-01）。重複と上限はサーバーも確かめる。
			if (isCurrent()) this.loadError = error;
		}
	}

	clear() {
		this.#loadRequest++;
		this.#owner = undefined;
		this.loadError = undefined;
		this.members = [];
		this.limit = 200;
		this.loaded = false;
		this.pending = [];
	}

	async toggle(actor: ActorView, included = !this.has(actor.did)) {
		const ownerDid = get(session)?.did;
		if (!ownerDid) throw new Error('Authentication required');
		const previous = this.members;
		this.members = included
			? [...this.members.filter((member) => member.did !== actor.did), actor]
			: this.members.filter((member) => member.did !== actor.did);
		this.pending = [...this.pending, actor.did];
		this.#changes++;
		try {
			await setPrivateListMember(actor.did, included);
			this.version++;
		} catch (error) {
			if (get(session)?.did === ownerDid) this.members = previous;
			throw error;
		} finally {
			this.#changes++;
			this.pending = this.pending.filter((did) => did !== actor.did);
		}
	}
}

export const privateList = new PrivateList();
