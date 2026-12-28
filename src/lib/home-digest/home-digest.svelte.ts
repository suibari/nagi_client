import {
	ackHomeDigest,
	ApiRequestError,
	getHomeDigest,
	isAuthorizationError,
	isNotImplementedError,
} from '$lib/api/appview';
import type { HomeDigest } from '$lib/api/types';
import { derived, get } from 'svelte/store';
import { session, oauthReady, onManualSignOut } from '$lib/oauth/session.svelte';
import { featureEnabled } from '$lib/preferences/feature-switches';
import { homeDigestUnread } from './notice';
import {
	reportHomeDigestDiagnostic,
	type HomeDigestFetchResult,
	type HomeDigestSkipReason,
	type HomeDigestTrigger,
} from './diagnostics';

/** おるすばんbotたん（FEED-33・FEED-34・UI-30）。アカウントごとにまとめを1つだけ持つ。 */
type State = {
	did?: string;
	digest?: HomeDigest;
	acking: boolean;
	ackFailed: boolean;
	/** 「わかった」を押したら作り直されていた（FEED-34）。新しい内容に入れ替えたことを知らせる。 */
	replaced: boolean;
	/**
	 * セッションが一時的に無いあいだだけ隠す（FEED-33）。まとめ自体は保持し、
	 * 同じアカウントで戻ったら再取得の結果を待たずにまた出す。サインアウトした
	 * ままでは出さず、別アカウントでサインインしたら refresh が捨てる。
	 */
	hidden: boolean;
};
const state = $state<State>({ acking: false, ackFailed: false, replaced: false, hidden: false });
let requestId = 0;

function show(digest: HomeDigest | undefined) {
	state.digest = digest?.items.length ? digest : undefined;
	state.hidden = false;
	homeDigestUnread.set(state.digest ? 1 : 0);
}

function suspend() {
	state.hidden = true;
	homeDigestUnread.set(0);
}

export const homeDigest = {
	get digest() {
		return state.hidden ? undefined : state.digest;
	},
	get acking() {
		return state.acking;
	},
	get ackFailed() {
		return state.ackFailed;
	},
	get replaced() {
		return state.replaced;
	},
	/**
	 * 取り直す。戻り値は結果分類（SEO-21）。権限不足（unauthorized）と未実装
	 * （not-implemented）は一般の失敗（failed）から分ける。
	 * discardIfEmpty は「わかった」の409後の読み直し用で、空なら閉じる（FEED-34）。
	 * 通常の再取得では空でも保持する（FEED-33）。
	 */
	async refresh(
		did: string,
		options: { discardIfEmpty?: boolean } = {},
	): Promise<HomeDigestFetchResult> {
		if (state.did !== did) {
			state.did = did;
			state.replaced = false;
			state.ackFailed = false;
			show(undefined);
		} else if (state.hidden && state.digest) {
			// 同じアカウントで戻った。保持していたまとめを先に出し直す（FEED-33）。
			state.hidden = false;
			homeDigestUnread.set(1);
		}
		const id = ++requestId;
		try {
			const result = await getHomeDigest();
			if (id !== requestId || state.did !== did) return 'failed';
			if (result.digest?.items.length) {
				if (result.digest.digestId !== state.digest?.digestId) state.replaced = false;
				show(result.digest);
				return 'updated';
			}
			// 一度出したまとめは、再取得で空が返っても「わかった」まで保持する（FEED-33）。
			if (!state.digest || options.discardIfEmpty) show(undefined);
			return 'empty';
		} catch (error) {
			if (id !== requestId || state.did !== did) return 'failed';
			// まとめを持たない AppView は、まとめが無いのと同じ（API-49）。
			// ただし一度出したまとめは、未実装エラーでも消さない（FEED-33）。
			if (isNotImplementedError(error)) {
				if (!state.digest) show(undefined);
				return 'not-implemented';
			}
			// 権限不足は短時間再試行しても直らないので分ける（FEED-33・SEO-21）。
			if (isAuthorizationError(error)) return 'unauthorized';
			console.error('Failed to fetch home digest:', error);
			return 'failed';
		}
	},
	async ack() {
		const did = state.did;
		const digest = state.digest;
		if (!did || !digest || state.acking) return;
		state.acking = true;
		state.ackFailed = false;
		try {
			await ackHomeDigest(digest);
			if (state.did !== did) return;
			++requestId;
			state.replaced = false;
			show(undefined);
		} catch (error) {
			if (state.did !== did) return;
			if (error instanceof ApiRequestError && error.status === 409) {
				// 作り直しが確定している。空なら閉じ、失敗なら残して知らせは出さない（FEED-34）。
				const outcome = await this.refresh(did, { discardIfEmpty: true });
				if (state.did !== did) return;
				state.replaced = outcome === 'updated' && Boolean(state.digest);
				state.ackFailed = outcome !== 'updated' && outcome !== 'empty';
			} else {
				state.ackFailed = true;
			}
		} finally {
			state.acking = false;
		}
	},
	clear() {
		++requestId;
		state.did = undefined;
		state.acking = false;
		state.ackFailed = false;
		state.replaced = false;
		show(undefined);
	},
};

/** 取得トリガーの間隔（FEED-33）。数値はここに集める。 */
export const HOME_DIGEST_PERIODIC_MS = 5 * 60_000;
export const HOME_DIGEST_THROTTLE_MS = 60_000;
export const HOME_DIGEST_RETRY_MS = 15_000;
export const HOME_DIGEST_DIAGNOSTIC_DEDUPE_MS = 30 * 60_000;

let activeRequest: ((trigger: HomeDigestTrigger) => void) | undefined;

/** ホームタブが表示されたときなど、画面側から取り直しを求める（FEED-33）。 */
export function requestHomeDigestRefresh(trigger: HomeDigestTrigger = 'home-tab'): void {
	activeRequest?.(trigger);
}

/**
 * 起動・サインイン・画面への復帰・フォーカス・ホームタブ表示・Push・定期（表示中のみ
 * 5分）で取り直す（FEED-33）。復帰系は60秒スロットルし、前回が失敗（未実装を含む）か
 * 未試行なら15秒で再試行を許可する。権限不足は短時間再試行の対象にしない。Pushは即時。
 * おるすばんbotたんを止めているあいだは取得せず、出さない（PROFILE-26）。
 * 止めていることが確定したとき（スイッチが明示的にオフ）だけ捨てる。セッションが
 * 一時的に無い・復元中のときは、保持したまま隠す（FEED-33）。
 * 発火しなかった理由と結果分類は診断に残す（SEO-21、同じ内容は30分に1回まで）。
 */
export function startHomeDigestNotice(): () => void {
	const viewer = derived(
		[session, oauthReady, featureEnabled('homeDigest')],
		([$session, $ready, $enabled]) => ({ did: $session?.did, ready: $ready, enabled: $enabled }),
	);
	let lastAttemptAt: number | undefined;
	let lastResult: HomeDigestFetchResult | undefined;
	let inFlightDid: string | undefined;
	const lastDiagnosticAt = new Map<string, number>();
	const report = (diagnostic: Parameters<typeof reportHomeDigestDiagnostic>[0]) => {
		const key = JSON.stringify(diagnostic);
		const now = Date.now();
		if (now - (lastDiagnosticAt.get(key) ?? -Infinity) < HOME_DIGEST_DIAGNOSTIC_DEDUPE_MS) return;
		lastDiagnosticAt.set(key, now);
		reportHomeDigestDiagnostic(diagnostic);
	};
	const skipped = (trigger: HomeDigestTrigger, reason: HomeDigestSkipReason) =>
		report({ event: 'skipped', trigger, reason });

	const attempt = (trigger: HomeDigestTrigger) => {
		const { did, ready, enabled } = get(viewer);
		if (!enabled) return skipped(trigger, 'switch-off');
		if (!ready) return skipped(trigger, 'oauth-not-ready');
		if (!did) return skipped(trigger, 'no-session');
		if (document.hidden) return skipped(trigger, 'hidden');
		if (inFlightDid === did) return skipped(trigger, 'in-flight');
		// 起動・サインイン（viewer）とPushは待たせない。定期は間隔自体が5分ある。
		if (trigger !== 'viewer' && trigger !== 'push' && lastAttemptAt !== undefined) {
			const retryable = lastResult === 'failed' || lastResult === 'not-implemented';
			const wait = retryable ? HOME_DIGEST_RETRY_MS : HOME_DIGEST_THROTTLE_MS;
			if (Date.now() - lastAttemptAt < wait) return skipped(trigger, 'throttled');
		}
		lastAttemptAt = Date.now();
		inFlightDid = did;
		void homeDigest
			.refresh(did)
			.then((result) => {
				// アカウントが替わっていたら、新しい側の状態を上書きしない。
				if (get(viewer).did !== did) return;
				lastResult = result;
				report({ event: 'fetch', trigger, result });
			})
			.finally(() => {
				if (inFlightDid === did) inFlightDid = undefined;
			});
	};
	activeRequest = attempt;

	// 自分でログアウトしたら捨てる。意図しないnull化では保持する（FEED-33）。
	const unsubscribeManualSignOut = onManualSignOut(() => homeDigest.clear());
	const unsubscribe = viewer.subscribe(({ did, ready, enabled }) => {
		if (!enabled) {
			homeDigest.clear();
			skipped('viewer', 'switch-off');
		} else if (ready && did) attempt('viewer');
		else {
			suspend();
			skipped('viewer', ready ? 'no-session' : 'oauth-not-ready');
		}
	});
	const onVisibility = () => {
		if (!document.hidden) attempt('visibility');
	};
	const onFocus = () => attempt('focus');
	const onPush = (event: MessageEvent) => {
		if (event.data?.type === 'nagi:push') attempt('push');
	};
	const periodic = setInterval(() => attempt('periodic'), HOME_DIGEST_PERIODIC_MS);
	document.addEventListener('visibilitychange', onVisibility);
	window.addEventListener('focus', onFocus);
	navigator.serviceWorker?.addEventListener('message', onPush);
	return () => {
		if (activeRequest === attempt) activeRequest = undefined;
		clearInterval(periodic);
		unsubscribeManualSignOut();
		unsubscribe();
		document.removeEventListener('visibilitychange', onVisibility);
		window.removeEventListener('focus', onFocus);
		navigator.serviceWorker?.removeEventListener('message', onPush);
		homeDigest.clear();
	};
}

/**
 * 右ペイン（FEED-33）。未ackのまとめがあれば、ラジオ・ニュースより新しいかどうかによらず
 * まとめを出す。まとめが無いときはラジオ・ニュースの新しい方。同時刻ならラジオ。
 */
export type SidebarFeature = 'digest' | 'radio' | 'news';
export function pickSidebarFeature(times: {
	digest?: string;
	radio?: string;
	news?: string;
}): SidebarFeature | undefined {
	if (times.digest) return 'digest';
	let best: SidebarFeature | undefined;
	let bestTime = -Infinity;
	for (const key of ['radio', 'news'] as const) {
		const value = times[key];
		if (!value) continue;
		const time = Date.parse(value) || 0;
		if (time > bestTime) {
			best = key;
			bestTime = time;
		}
	}
	return best;
}
