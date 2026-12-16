import { MediaQuery } from 'svelte/reactivity';
import { appviewPutPreferences } from '$lib/api/appview';
import type { OAuthSession } from '$lib/oauth/session.svelte';
import { getSharedPreferences } from '$lib/preferences/shared-read';
import { announcements, listAnnouncements, unreadAnnouncements } from './announcements';
import { readClosedAnnouncements, writeClosedAnnouncements } from './closed-storage';

/** 右サイドバーが出る幅（shell.css）。それ未満では上部のバーに出す。 */
export const railWidth = new MediaQuery('(min-width: 1180px)', false);

const CLOCK_MS = 10 * 60_000;
const union = (...lists: readonly (readonly string[])[]) => [...new Set(lists.flat())];

/** いま出すお知らせと、閉じた記録（UI-19・UI-20）。 */
class AnnouncementCenter {
	#closed = $state<string[]>([]);
	/** 閉じた記録を読み終えるまでは出さない。閉じたものを一瞬見せないため。 */
	#ready = $state(false);
	#guest = $state(true);
	#now = $state(Date.now());
	#viewer: OAuthSession | null | undefined;

	#unread = $derived(
		this.#ready
			? unreadAnnouncements(announcements, {
					now: this.#now,
					guest: this.#guest,
					closed: this.#closed,
				})
			: [],
	);
	/** 画面に出す1件。 */
	current = $derived(this.#unread.at(0));
	past = $derived(listAnnouncements(announcements, { now: this.#now, guest: this.#guest }));

	isUnread(id: string): boolean {
		return this.#unread.some((item) => item.id === id);
	}

	/** 開いたままの画面でも、公開日時と期限を過ぎたら出し分ける。 */
	startClock(): () => void {
		this.#now = Date.now();
		const timer = setInterval(() => (this.#now = Date.now()), CLOCK_MS);
		return () => clearInterval(timer);
	}

	/** 認証の復元後と、アカウントが替わるたびに呼ぶ。 */
	async open(viewer: OAuthSession | null): Promise<void> {
		if (this.#viewer === viewer) return;
		const sameAccount = Boolean(viewer && this.#viewer?.did === viewer.did);
		this.#viewer = viewer;
		// 権限の更新などでセッションだけが入れ替わったときは、出しているものを引っ込めない。
		if (sameAccount && this.#ready) return;
		const did = viewer?.did;
		this.#guest = !viewer;
		this.#ready = !viewer;
		// ログイン前にこの端末で閉じたものは、ログイン後も出さない。
		this.#closed = union(readClosedAnnouncements(did), did ? readClosedAnnouncements() : []);
		if (!viewer) return;
		try {
			const { announcementsClosed: saved } = await getSharedPreferences(viewer);
			if (this.#viewer?.did !== did) return;
			// 旧 AppView は項目ごと返さない。そのときは端末の記録だけで動く。
			if (saved) {
				const unsent = this.#closed.filter(
					(id) => !saved.includes(id) && announcements.some((item) => item.id === id),
				);
				this.#closed = union(this.#closed, saved);
				writeClosedAnnouncements(this.#closed, did);
				if (unsent.length) void this.#send(unsent, viewer);
			}
		} catch {
			// 読めなければ端末の記録だけで出す。届かないより、もう一度出るほうを選ぶ。
		} finally {
			if (this.#viewer?.did === did) this.#ready = true;
		}
	}

	close(id: string) {
		const viewer = this.#viewer;
		this.#closed = union(this.#closed, [id]);
		writeClosedAnnouncements(this.#closed, viewer?.did);
		if (viewer) void this.#send([id], viewer);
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
