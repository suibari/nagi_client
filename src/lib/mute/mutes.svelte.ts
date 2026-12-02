import { get } from 'svelte/store';
import { deleteReportHide, getMutes, getReportHides, setMute } from '$lib/api/appview';
import type { ActorView, MuteSubjectType, ReportHideView } from '$lib/api/types';
import { session } from '$lib/oauth/session.svelte';
import { normalizeTag } from '$lib/tags';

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
	 * 通報して自分にだけ見えなくしたもの（MOD-06）。投稿とリアクションの除外は AppView が行い、
	 * ここは設定画面の一覧と、絵文字（候補・名前での表示）の手元の判定に使う。
	 */
	reportHides = $state<ReportHideView[]>([]);
	hiddenEmojis = $derived(
		this.reportHides.flatMap((item) => (item.subjectType === 'emoji' ? [item.subject] : [])),
	);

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
	hidesEmoji(uri: string) {
		return this.hiddenEmojis.includes(uri);
	}
	isPending(subject: string) {
		return this.pending.includes(subject);
	}

	/** サインイン後に1回だけ読む。未ログインなら空のままにする。 */
	async load() {
		if (!get(session)) {
			this.clear();
			return;
		}
		try {
			const view = await getMutes();
			// 一覧の欠けで、仮の除外を使う画面ごと落とさない。
			this.actors = view.actors ?? [];
			this.tags = view.tags ?? [];
			this.loaded = true;
			void this.loadReportHides();
		} catch {
			// 取得できなくてもサーバ側のフィルタは効くので、閲覧自体は止めない。
			this.loaded = false;
		}
	}

	/** 通報して自分にだけ見えなくしたもの。古いセッションで読めなくても閲覧は止めない。 */
	async loadReportHides() {
		if (!get(session)) return;
		try {
			this.reportHides = (await getReportHides()).items ?? [];
		} catch {
			// 権限不足などで読めなくても、投稿とリアクションの除外は AppView 側で効く。
		}
	}

	/** 通報して自分には表示しないことにした。フィードを取り直して反映する。 */
	async reportHidden() {
		this.version += 1;
		await this.loadReportHides();
	}

	/** 非表示を解除する。失敗したら一覧を戻す。 */
	async unhide(item: ReportHideView) {
		const previous = this.reportHides;
		const key = (value: ReportHideView) =>
			`${value.subjectType} ${value.subject} ${value.reactor?.did ?? ''}`;
		this.reportHides = this.reportHides.filter((value) => key(value) !== key(item));
		try {
			await deleteReportHide({
				subjectType: item.subjectType,
				subject: item.subject,
				...(item.reactor ? { reactorDid: item.reactor.did } : {}),
			});
			this.version += 1;
		} catch (error) {
			this.reportHides = previous;
			throw error;
		}
	}

	clear() {
		this.reportHides = [];
		this.actors = [];
		this.tags = [];
		this.pending = [];
		this.loaded = false;
	}

	/** 楽観的に反映してから API を呼び、失敗したら巻き戻す。 */
	async toggleActor(actor: ActorView, muted = !this.hasActor(actor.did)) {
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
		this.pending = [...this.pending, subject];
		try {
			await setMute(subjectType, subject, muted);
			this.version += 1;
		} catch (error) {
			rollback();
			throw error;
		} finally {
			this.pending = this.pending.filter((value) => value !== subject);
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
