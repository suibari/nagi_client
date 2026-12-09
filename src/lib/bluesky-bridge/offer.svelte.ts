/**
 * 新規作成直後の「Blueskyから引き継ぐ」案内（PROFILE-11）。チュートリアルより先に出す。
 * 記録は DID ごとに localStorage へ置き、答えるまでは再読み込みでも出し直す。
 * 記録の無い DID（既存ユーザー・別端末）には出さない。
 */
const storageKey = (did: string) => `nagi-bluesky-bridge-offer:${did}`;

type Saved = 'offered' | 'answered';

function read(did: string): Saved | null {
	try {
		const value = localStorage.getItem(storageKey(did));
		return value === 'offered' || value === 'answered' ? value : null;
	} catch {
		return null;
	}
}

function write(did: string, value: Saved) {
	try {
		localStorage.setItem(storageKey(did), value);
	} catch {
		// 保存できなくても、このタブの中では状態を持ち続ける。
	}
}

class BlueskyBridgeOffer {
	#did: string | undefined;
	open = $state(false);

	/** サインイン中の DID に切り替える。答えていない案内があれば開き直す。 */
	load(did: string | undefined) {
		if (did === this.#did) return;
		this.#did = did;
		this.open = Boolean(did && read(did) === 'offered');
	}

	/** 新規作成直後に呼ぶ。 */
	start(did: string) {
		this.#did = did;
		if (read(did) === 'answered') return;
		write(did, 'offered');
		this.open = true;
	}

	/** 閉じる・始める。以後この端末と DID では出さない。 */
	answer() {
		if (this.#did) write(this.#did, 'answered');
		this.open = false;
	}
}

export const blueskyBridgeOffer = new BlueskyBridgeOffer();
