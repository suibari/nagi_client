import {
	ackHomeDigest,
	ApiRequestError,
	getHomeDigest,
	isNotImplementedError,
} from '$lib/api/appview';
import type { HomeDigest } from '$lib/api/types';
import { derived, get } from 'svelte/store';
import { session, oauthReady } from '$lib/oauth/session.svelte';
import { featureEnabled } from '$lib/preferences/feature-switches';
import { homeDigestUnread } from './notice';

/** おるすばんbotたん（FEED-33・FEED-34・UI-30）。アカウントごとにまとめを1つだけ持つ。 */
type State = {
	did?: string;
	digest?: HomeDigest;
	acking: boolean;
	ackFailed: boolean;
	/** 「わかった」を押したら作り直されていた（FEED-34）。新しい内容に入れ替えたことを知らせる。 */
	replaced: boolean;
};
const state = $state<State>({ acking: false, ackFailed: false, replaced: false });
let requestId = 0;

function show(digest: HomeDigest | undefined) {
	state.digest = digest?.items.length ? digest : undefined;
	homeDigestUnread.set(state.digest ? 1 : 0);
}

export const homeDigest = {
	get digest() {
		return state.digest;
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
	async refresh(did: string) {
		if (state.did !== did) {
			state.did = did;
			state.replaced = false;
			state.ackFailed = false;
			show(undefined);
		}
		const id = ++requestId;
		try {
			const result = await getHomeDigest();
			if (id !== requestId || state.did !== did) return;
			if (result.digest?.digestId !== state.digest?.digestId) state.replaced = false;
			show(result.digest);
		} catch (error) {
			if (id !== requestId || state.did !== did) return;
			// まとめを持たない AppView は、まとめが無いのと同じ（API-49）。
			if (isNotImplementedError(error)) return show(undefined);
			console.error('Failed to fetch home digest:', error);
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
				await this.refresh(did);
				state.replaced = Boolean(state.digest);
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

/**
 * 起動・サインイン・画面への復帰・Push の受信で取り直す。定期取得はしない（FEED-33）。
 * おるすばんbotたんを止めているあいだは取得せず、出さない（PROFILE-26）。
 */
export function startHomeDigestNotice(): () => void {
	const viewer = derived(
		[session, oauthReady, featureEnabled('homeDigest')],
		([$session, $ready, $enabled]) => ($ready && $enabled ? $session?.did : undefined),
	);
	const unsubscribe = viewer.subscribe((did) => {
		if (did) void homeDigest.refresh(did);
		else homeDigest.clear();
	});
	const again = () => {
		const did = get(viewer);
		if (did && !document.hidden) void homeDigest.refresh(did);
	};
	const onPush = (event: MessageEvent) => {
		if (event.data?.type === 'nagi:push') again();
	};
	document.addEventListener('visibilitychange', again);
	navigator.serviceWorker?.addEventListener('message', onPush);
	return () => {
		unsubscribe();
		document.removeEventListener('visibilitychange', again);
		navigator.serviceWorker?.removeEventListener('message', onPush);
		homeDigest.clear();
	};
}

/** 右ペイン（FEED-33）。ラジオ・ニュース・まとめのうち新しいもの。同時刻ならまとめ、ラジオ、ニュースの順。 */
export type SidebarFeature = 'digest' | 'radio' | 'news';
export function pickSidebarFeature(times: {
	digest?: string;
	radio?: string;
	news?: string;
}): SidebarFeature | undefined {
	const order: SidebarFeature[] = ['digest', 'radio', 'news'];
	let best: SidebarFeature | undefined;
	let bestTime = -Infinity;
	for (const key of order) {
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
