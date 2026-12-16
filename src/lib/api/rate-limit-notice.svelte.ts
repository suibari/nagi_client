import { browser } from '$app/environment';

/** 読み取りが429の待ち時間に入っているか（API-29）。案内の表示に使う。 */
class RateLimitNotice {
	#waiting = $state(0);

	get visible() {
		return this.#waiting > 0;
	}

	/** 待ち始めを記録し、終わりを記録する関数を返す。 */
	begin(): () => void {
		// プリレンダ中に数えると、待ちの案内が静的なHTMLに残る。
		if (!browser) return () => {};
		this.#waiting++;
		return () => {
			this.#waiting--;
		};
	}
}

export const rateLimitNotice = new RateLimitNotice();
