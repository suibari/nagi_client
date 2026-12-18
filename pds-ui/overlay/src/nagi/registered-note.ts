const KEY = 'nagi_registered';

/** 登録を終えてログイン画面へ進むとき、作ったハンドルを同じ認可要求のログイン画面へ渡す（AUTH-17）。 */
export function rememberRegistered(requestUri: string, handle: string): void {
	sessionStorage.setItem(KEY, JSON.stringify({ requestUri, handle }));
}

export function takeRegistered(requestUri: string | null): string | null {
	const raw = sessionStorage.getItem(KEY);
	if (!raw || !requestUri) return null;
	try {
		const note = JSON.parse(raw) as { requestUri?: unknown; handle?: unknown };
		if (note.requestUri !== requestUri || typeof note.handle !== 'string') return null;
		sessionStorage.removeItem(KEY);
		return note.handle;
	} catch {
		sessionStorage.removeItem(KEY);
		return null;
	}
}

/** ログインとして始まった認可要求では、サーバーは登録としての完了を断る。期限切れとは説明の文で見分ける。 */
export function isLoginFlowRefusal(data: {
	error?: unknown;
	error_description?: unknown;
}): boolean {
	return (
		data.error === 'invalid_request' &&
		typeof data.error_description === 'string' &&
		/only for registration flows/i.test(data.error_description)
	);
}
