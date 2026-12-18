import { feedTabs } from '$lib/feed-tabs/feed-tabs.svelte';

/**
 * 「Nagiのはじめかた」チェックリストと初週の案内（PROFILE-03・PROFILE-21）。
 *
 * 進捗は DID ごとに localStorage へ置く。サーバーに持たないのは、取りこぼしても困らない案内だから。
 */
export type TutorialTask = 'reaction' | 'card' | 'post';
export const TUTORIAL_TASKS: TutorialTask[] = ['reaction', 'card', 'post'];

export type FirstWeekHint = 'trilines' | 'mood' | 'tabs' | 'zenkatsu';
const FIRST_WEEK_HINTS: FirstWeekHint[] = ['trilines', 'mood', 'tabs', 'zenkatsu'];

/** 登録からの日ごとの案内（PROFILE-21）。載っていない日は出さない。 */
const SCHEDULE: Partial<Record<number, FirstWeekHint>> = {
	2: 'trilines',
	3: 'trilines',
	4: 'mood',
	5: 'mood',
	6: 'tabs',
	7: 'tabs',
	8: 'zenkatsu',
	9: 'zenkatsu',
};
/** 書いたことのある人にだけ出す案内。 */
const NEEDS_POST: FirstWeekHint[] = ['trilines', 'mood'];

export type HintEnvironment = {
	/** Blueskyのフィードのタブを持っているか。設定の同期を待つまでは undefined（分からない）。 */
	hasBskyTab?: boolean;
};

type Saved = {
	done: TutorialTask[];
	dismissed?: boolean;
	celebrated?: boolean;
	/** 記録を作った日（端末の日付、YYYY-MM-DD）。無い記録は初週の案内の対象外。 */
	startedOn?: string;
	/** 使った初週の案内。 */
	used?: FirstWeekHint[];
	/** 初週の案内を閉じた日。 */
	closedOn?: string;
};

const storageKey = (did: string) => `nagi-welcome-tutorial:${did}`;

/** 端末の日付。初週は利用者の暮らしの1日で数える。 */
export function localDay(date: Date = new Date()): string {
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

/** 登録日を1日目とした日数。日付が読めなければ undefined。 */
export function dayNumber(startedOn: string, today: string): number | undefined {
	const parse = (value: string) => {
		const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
		return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : NaN;
	};
	const diff = (parse(today) - parse(startedOn)) / 86_400_000;
	return Number.isFinite(diff) ? diff + 1 : undefined;
}

/** その日に出す初週の案内（PROFILE-21）。使わなかった案内を後ろの日へ繰り越さない。 */
export function firstWeekHintFor(
	saved: Saved | null,
	today: string,
	env: HintEnvironment = {},
): FirstWeekHint | undefined {
	if (!saved?.startedOn || saved.dismissed || saved.closedOn === today) return undefined;
	const day = dayNumber(saved.startedOn, today);
	const hint = day === undefined ? undefined : SCHEDULE[day];
	if (!hint || saved.used?.includes(hint)) return undefined;
	// 書いていない人に、書くことを前提にした案内は出さない。
	if (NEEDS_POST.includes(hint) && !saved.done.includes('post')) return undefined;
	if (hint === 'tabs' && env.hasBskyTab !== false) return undefined;
	return hint;
}

function read(did: string): Saved | null {
	try {
		const raw = localStorage.getItem(storageKey(did));
		if (!raw) return null;
		const value = JSON.parse(raw) as Partial<Saved>;
		const done = Array.isArray(value.done)
			? TUTORIAL_TASKS.filter((task) => value.done?.includes(task))
			: [];
		const used = Array.isArray(value.used)
			? FIRST_WEEK_HINTS.filter((hint) => value.used?.includes(hint))
			: [];
		const day = (v: unknown) => (typeof v === 'string' ? v : undefined);
		return {
			done,
			dismissed: value.dismissed === true,
			celebrated: value.celebrated === true,
			startedOn: day(value.startedOn),
			used,
			closedOn: day(value.closedOn),
		};
	} catch {
		return null;
	}
}

function write(did: string, saved: Saved) {
	try {
		localStorage.setItem(storageKey(did), JSON.stringify(saved));
	} catch {
		// 保存できなくても、このタブの中では進捗を持ち続ける。
	}
}

class WelcomeTutorial {
	#did: string | undefined;
	saved = $state<Saved | null>(null);
	open = $state(false);
	/** 3つ目が済んだ瞬間だけ true。コンフェッティを1回だけ出すのに使う。 */
	celebrating = $state(false);
	/** 日付をまたいだら案内を選び直す。FeedHome の表示中に更新する。 */
	today = $state(localDay());
	/** 設定の同期を待ってタブ構成が分かったか。待たずに判定すると、別の端末で足したBlueskyのタブを見落とす。 */
	tabsKnown = $state(false);

	get done(): TutorialTask[] {
		return this.saved?.done ?? [];
	}
	get complete(): boolean {
		return this.done.length === TUTORIAL_TASKS.length;
	}
	/**
	 * フィードの入口を出すか。済ませた・もう出さないを選んだら消す。
	 * 項目を入れ替える前に全部済ませて祝われた人にも出し直さない。
	 */
	get showEntry(): boolean {
		return Boolean(this.saved && !this.saved.dismissed && !this.saved.celebrated && !this.complete);
	}
	/** 今日の初週の案内。入口の枠をチュートリアルより優先して使う。 */
	get hint(): FirstWeekHint | undefined {
		const hasBskyTab = this.tabsKnown
			? feedTabs.tabs.some((tab) => tab.kind === 'bsky')
			: undefined;
		return firstWeekHintFor(this.saved, this.today, { hasBskyTab });
	}

	/** サインイン中の DID に切り替える。記録が無ければ対象外。 */
	load(did: string | undefined) {
		if (did === this.#did) return;
		this.#did = did;
		this.saved = did ? read(did) : null;
		this.tabsKnown = false;
		this.open = false;
		this.celebrating = false;
	}

	/** 新規ユーザーとして始める。プロフィールを自動作成した直後に呼ぶ。 */
	start(did: string, today: string = localDay()) {
		this.#did = did;
		this.saved = read(did) ?? { done: [], startedOn: today };
		this.#persist();
		this.open = true;
	}

	markDone(task: TutorialTask) {
		const saved = this.saved;
		if (!saved || saved.done.includes(task)) return;
		const done = TUTORIAL_TASKS.filter((t) => t === task || saved.done.includes(t));
		const finished = done.length === TUTORIAL_TASKS.length && !saved.celebrated;
		this.saved = { ...saved, done, celebrated: saved.celebrated || finished };
		this.#persist();
		// 全部済んだら、閉じていても開き直して一緒に喜ぶ（もう出さないを選んだ人にも）。
		if (finished) {
			this.celebrating = true;
			this.open = true;
		}
	}

	/** 初週の案内を使った。同じ案内は翌日も出さない。 */
	markHintUsed(hint: FirstWeekHint) {
		const saved = this.saved;
		if (!saved || saved.used?.includes(hint)) return;
		this.saved = { ...saved, used: [...(saved.used ?? []), hint] };
		this.#persist();
	}

	/** 初週の案内を今日だけ閉じる。 */
	closeHintToday() {
		if (!this.saved) return;
		this.saved = { ...this.saved, closedOn: this.today };
		this.#persist();
	}

	/** 記録の無い人が開いても記録は作らない。作るとフィードの入口やお祝いが後から出る。 */
	show() {
		if (this.#did) this.open = true;
	}

	close() {
		this.open = false;
		this.celebrating = false;
	}

	/** フィードの入口を消す。進捗の記録は続ける。 */
	dismiss() {
		if (!this.saved) return;
		this.saved = { ...this.saved, dismissed: true };
		this.#persist();
		this.open = false;
	}

	#persist() {
		if (this.#did && this.saved) write(this.#did, this.saved);
	}
}

export const welcomeTutorial = new WelcomeTutorial();
