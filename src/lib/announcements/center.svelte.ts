import { MediaQuery } from 'svelte/reactivity';
import { appviewPutPreferences, getAnnouncements } from '$lib/api/appview';
import type { OAuthSession } from '$lib/oauth/session.svelte';
import { getSharedPreferences } from '$lib/preferences/shared-read';
import { listAnnouncements, unreadAnnouncements, type Announcement } from './announcements';
import { readableAnnouncements, readCachedAnnouncements, writeCachedAnnouncements } from './cache';
import { readClosedAnnouncements, writeClosedAnnouncements } from './closed-storage';

/** 右サイドバーが出る幅（shell.css）。それ未満では上部のバーに出す。 */
export const railWidth = new MediaQuery('(min-width: 1180px)', false);

const CLOCK_MS = 10 * 60_000;
/** タブを行き来するたびには読み直さない。 */
const FRESH_MS = 60_000;
const union = (...lists: readonly (readonly string[])[]) => [...new Set(lists.flat())];

/** いま出すお知らせと、閉じた記録（UI-19・UI-20）。 */
class AnnouncementCenter {
	#items = $state.raw<Announcement[]>([]);
	/** 一覧の取得の状態。端末の控えで出しているあいだも 'ready' とする。 */
	status = $state<'loading' | 'ready' | 'failed'>('loading');
	#loading: Promise<void> | undefined;
	#loadedAt = 0;
	#closed = $state<string[]>([]);
	/** 閉じた記録を読み終えるまでは出さない。閉じたものを一瞬見せないため。 */
	#ready = $state(false);
	#guest = $state(true);
	#now = $state(Date.now());
	#viewer: OAuthSession | null | undefined;

	#unread = $derived(
		this.#ready
			? unreadAnnouncements(this.#items, {
					now: this.#now,
					guest: this.#guest,
					closed: this.#closed,
				})
			: [],
	);
	/** 画面に出す1件。 */
	current = $derived(this.#unread.at(0));
	past = $derived(listAnnouncements(this.#items, { now: this.#now, guest: this.#guest }));

	isUnread(id: string): boolean {
		return this.#unread.some((item) => item.id === id);
	}

	/** 取得できなければ、最後に受け取った内容で出す。 */
	load(): Promise<void> {
		return (this.#loading ??= getAnnouncements()
			.then((items) => {
				this.#items = readableAnnouncements(items);
				this.#loadedAt = this.#now = Date.now();
				this.status = 'ready';
				writeCachedAnnouncements(this.#items);
			})
			.catch(() => {
				if (this.status === 'ready') return;
				const cached = readCachedAnnouncements();
				this.#items = cached ?? [];
				this.status = cached ? 'ready' : 'failed';
			})
			.finally(() => (this.#loading = undefined)));
	}

	#refresh(minAge: number) {
		this.#now = Date.now();
		if (!document.hidden && this.#now - this.#loadedAt >= minAge) void this.load();
	}

	/** 開いたままの画面でも、新しいお知らせを読み、公開日時と期限を過ぎたら出し分ける。 */
	startClock(): () => void {
		const timer = setInterval(() => this.#refresh(0), CLOCK_MS);
		const onVisible = () => this.#refresh(FRESH_MS);
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', onVisible);
		};
	}

	/** 認証の復元後と、アカウントが替わるたびに呼ぶ。 */
	async open(viewer: OAuthSession | null): Promise<void> {
		if (this.#viewer === viewer) return;
		const sameAccount = Boolean(viewer && this.#viewer?.did === viewer.did);
		this.#viewer = viewer;
		const loading = this.#loadedAt ? undefined : this.load();
		// 権限の更新などでセッションだけが入れ替わったときは、出しているものを引っ込めない。
		if (sameAccount && this.#ready) return;
		const did = viewer?.did;
		this.#guest = !viewer;
		this.#ready = !viewer;
		// ログイン前にこの端末で閉じたものは、ログイン後も出さない。
		this.#closed = union(readClosedAnnouncements(did), did ? readClosedAnnouncements() : []);
		if (!viewer) return loading;
		let saved: string[] | undefined;
		try {
			({ announcementsClosed: saved } = await getSharedPreferences(viewer));
			if (this.#viewer?.did !== did) return;
		} catch {
			// 読めなければ端末の記録だけで出す。届かないより、もう一度出るほうを選ぶ。
		} finally {
			if (this.#viewer?.did === did) {
				const local = this.#closed;
				this.#closed = union(local, saved ?? []);
				this.#ready = true;
				// 旧 AppView は項目ごと返さない。そのときは端末の記録だけで動く。
				if (saved) {
					writeClosedAnnouncements(this.#closed, did);
					void this.#sendMissing(local, saved, viewer, loading);
				}
			}
		}
		await loading;
	}

	close(id: string) {
		const viewer = this.#viewer;
		this.#closed = union(this.#closed, [id]);
		writeClosedAnnouncements(this.#closed, viewer?.did);
		if (viewer) void this.#send([id], viewer);
	}

	/** 端末にしか無い記録を送り直す。もう配信していないお知らせの分は送らない。 */
	async #sendMissing(
		local: string[],
		saved: string[],
		viewer: OAuthSession,
		loading: Promise<void> | undefined,
	) {
		await loading;
		const unsent = local.filter(
			(id) => !saved.includes(id) && this.#items.some((item) => item.id === id),
		);
		if (unsent.length) await this.#send(unsent, viewer);
	}

	async #send(ids: string[], viewer: OAuthSession) {
		try {
			await appviewPutPreferences({ announcementsClosed: ids }, viewer);
		} catch (cause) {
			// 端末には残っているので、次に開いたときに送り直す。
			console.warn('Failed to save closed announcements:', cause);
		}
	}
}

export const announcementCenter = new AnnouncementCenter();
