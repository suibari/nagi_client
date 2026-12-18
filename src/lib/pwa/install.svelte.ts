/**
 * ホーム画面への追加（PWAのインストール）を案内できるか（PROFILE-21）。
 *
 * ブラウザが beforeinstallprompt を出したときだけ「インストールできる」とみなす。
 * iOS Safari はこのイベントを出さないので、ここでは常にインストールできない扱いになる。
 * preventDefault は呼ばない。呼ぶと、案内を出さない日にもブラウザ自身の案内まで止めてしまう。
 */
type InstallPromptEvent = Event & {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export function isStandalone(): boolean {
	if (typeof window === 'undefined') return false;
	return (
		window.matchMedia?.('(display-mode: standalone)').matches === true ||
		// iOS Safari 独自プロパティ
		(navigator as Navigator & { standalone?: boolean }).standalone === true
	);
}

class PwaInstall {
	#event: InstallPromptEvent | undefined;
	/** いまインストールを促せるか。 */
	installable = $state(false);

	capture(event: Event) {
		const prompt = (event as Partial<InstallPromptEvent>).prompt;
		if (typeof prompt !== 'function' || isStandalone()) return;
		this.#event = event as InstallPromptEvent;
		this.installable = true;
	}

	installed() {
		this.#event = undefined;
		this.installable = false;
	}

	/** ブラウザのインストールの確認を出す。イベントは1回しか使えないので、使ったら手放す。 */
	async prompt(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
		const event = this.#event;
		if (!event) return 'unavailable';
		this.#event = undefined;
		this.installable = false;
		try {
			await event.prompt();
			const choice = await event.userChoice;
			return choice.outcome;
		} catch {
			return 'unavailable';
		}
	}
}

export const pwaInstall = new PwaInstall();

if (typeof window !== 'undefined') {
	window.addEventListener('beforeinstallprompt', (event) => pwaInstall.capture(event));
	window.addEventListener('appinstalled', () => pwaInstall.installed());
}
