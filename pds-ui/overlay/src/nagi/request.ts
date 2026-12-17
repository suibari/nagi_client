import { NAGI_LOGIN_URL } from './links';

/** 認可を取り消してNagiへ戻る。取り消せなくても、Nagiのログイン画面へは戻す。 */
export async function cancelRequest(requestUri: string | null): Promise<void> {
	try {
		const response = await fetch('/oauth/authorize/deny', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
			body: JSON.stringify({ request_uri: requestUri }),
		});
		const data = await response.json();
		if (response.ok && data.redirect_uri) {
			window.location.href = data.redirect_uri;
			return;
		}
	} catch (error) {
		console.error('Failed to cancel the request', error);
	}
	window.location.href = NAGI_LOGIN_URL;
}

export async function isRequestExpired(requestUri: string): Promise<boolean> {
	const response = await fetch(`/oauth/authorize?request_uri=${encodeURIComponent(requestUri)}`, {
		headers: { Accept: 'application/json' },
	});
	return response.status === 400;
}
