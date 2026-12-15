import type { BeforeSendEvent } from '@vercel/analytics';

export const COMPOSE_INTENT_PATH = '/compose';

/** 別のURLの途中（`https://a.example` に対する `https://a.example/x`）は、含まれていると数えない。 */
function includesUrl(text: string, url: string): boolean {
	for (let at = text.indexOf(url); at >= 0; at = text.indexOf(url, at + 1)) {
		if (!/^(?:[\w\-/?#=&%~+]|[.,:;@!]\w)/.test(text.slice(at + url.length))) return true;
	}
	return false;
}

/** 投稿インテント（POST-14）のクエリから、投稿画面に入れる本文を作る。 */
export function composeIntentText(params: URLSearchParams): string {
	const text = (params.get('text') ?? '').replace(/\r\n?/g, '\n').trim();
	const url = (params.get('url') ?? '').trim();
	if (!url || includesUrl(text, url)) return text;
	return text ? `${text}\n${url}` : url;
}

/** ログイン後に戻るパス。受け取った文面だけを残し、ほかのクエリは引き継がない。 */
export const composeIntentPath = (text: string) =>
	text ? `${COMPOSE_INTENT_PATH}?${new URLSearchParams({ text })}` : COMPOSE_INTENT_PATH;

/** SEO-13: 文面を解析へ送らない。 */
export function redactComposeIntentUrl(event: BeforeSendEvent): BeforeSendEvent {
	const url = new URL(event.url, 'https://nagi.suibari.com');
	if (url.pathname !== COMPOSE_INTENT_PATH) return event;
	return { ...event, url: url.origin + url.pathname };
}
