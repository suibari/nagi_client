/**
 * この端末に登録済みのアカウント（AUTH-11）。表示と切り替え先の候補にだけ使い、
 * 切り替えられるかはOAuthセッションの復元で決める（AUTH-02）。
 */
export type RegisteredAccount = {
	did: string;
	handle?: string;
	displayName?: string;
	avatar?: string;
};

const STORAGE_KEY = 'nagi.accounts';

function parse(raw: string | null): RegisteredAccount[] {
	try {
		const value = JSON.parse(raw ?? '[]');
		if (!Array.isArray(value)) return [];
		const seen = new Set<string>();
		return value.flatMap((item) => {
			if (!item || typeof item.did !== 'string' || !item.did.startsWith('did:')) return [];
			if (seen.has(item.did)) return [];
			seen.add(item.did);
			const text = (key: string) => (typeof item[key] === 'string' ? item[key] : undefined);
			return [
				{
					did: item.did,
					handle: text('handle'),
					displayName: text('displayName'),
					avatar: text('avatar'),
				},
			];
		});
	} catch {
		return [];
	}
}

function read(): RegisteredAccount[] {
	try {
		return parse(localStorage.getItem(STORAGE_KEY));
	} catch {
		return [];
	}
}

class RegisteredAccounts {
	list = $state<RegisteredAccount[]>([]);

	constructor() {
		if (typeof window === 'undefined') return;
		this.list = read();
		// 別タブでのログイン・ログアウトも一覧に反映する。
		window.addEventListener('storage', (event) => {
			if (event.key === STORAGE_KEY) this.list = parse(event.newValue);
		});
	}

	/** 追加または更新する。渡さなかった項目は前の値を保つ。 */
	remember(account: RegisteredAccount) {
		const current = read();
		const index = current.findIndex((item) => item.did === account.did);
		const defined = Object.fromEntries(
			Object.entries(account).filter(([, value]) => value !== undefined),
		) as RegisteredAccount;
		if (index === -1) current.push(defined);
		else current[index] = { ...current[index], ...defined };
		this.#write(current);
	}

	forget(did: string) {
		this.#write(read().filter((item) => item.did !== did));
	}

	has(did: string): boolean {
		return this.list.some((item) => item.did === did);
	}

	#write(next: RegisteredAccount[]) {
		this.list = next;
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
		} catch {
			// 一覧は表示用。保存できなくてもOAuthセッションは変わらない。
		}
	}
}

export const registeredAccounts = new RegisteredAccounts();
