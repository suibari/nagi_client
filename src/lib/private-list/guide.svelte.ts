import type { ActorView } from '$lib/api/types';

/**
 * 自分と botたん以外がホームリストにいるか（FEED-26）。どちらもホームには常に出るので、
 * いても「見る相手を選んだ」ことにはならない。
 */
export function hasOthersInHome(
	members: readonly ActorView[],
	ownDid: string,
	botDid?: string,
): boolean {
	return members.some(
		(member) => member.did !== ownDid && member.did !== botDid && member.isBot !== true,
	);
}

export const homeListGuideStorageKey = (did: string) => `nagi-home-list-guide:${did}`;

/** 案内を閉じた記録。端末の DID ごとに持つ。 */
class HomeListGuide {
	/** 保存できない端末でも、開いているあいだは閉じたままにする。 */
	#closed = $state<string[]>([]);

	dismissed(did: string): boolean {
		if (this.#closed.includes(did)) return true;
		try {
			return localStorage.getItem(homeListGuideStorageKey(did)) === 'dismissed';
		} catch {
			return false;
		}
	}

	dismiss(did: string) {
		this.#closed = [...this.#closed, did];
		try {
			localStorage.setItem(homeListGuideStorageKey(did), 'dismissed');
		} catch {
			// 保存できなければ、次に開いたときにまた案内する。
		}
	}
}

export const homeListGuide = new HomeListGuide();
