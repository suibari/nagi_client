/** VAPID公開鍵（base64url）を PushManager.subscribe が受け取るバイト列にする。 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
	const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
	const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
	const raw = atob(base64);
	const output = new Uint8Array(raw.length);
	for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
	return output;
}

/**
 * 購読を作ったときの公開鍵が、今のVAPID公開鍵と同じか（NOTIFY-17）。
 * PushSubscription.options を返さないブラウザでは判断できないので null を返し、張り替えない。
 */
export function subscriptionKeyMatches(
	subscription: Pick<PushSubscription, 'options'>,
	vapidKey: string,
): boolean | null {
	const key = subscription.options?.applicationServerKey;
	if (!key || !vapidKey) return null;
	const current = urlBase64ToUint8Array(vapidKey);
	const actual = new Uint8Array(key);
	return actual.length === current.length && actual.every((byte, i) => byte === current[i]);
}
