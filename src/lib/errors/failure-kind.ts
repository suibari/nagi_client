/**
 * 操作の失敗を、利用者に伝える分類へまとめる（UI-24）。
 *
 * 判定材料は `@atproto/xrpc` の XRPCError、AppView の ApiRequestError、
 * `@atproto/oauth-client` の OAuthResolverError / OAuthResponseError / Token*Error、
 * `@atproto-labs/fetch` の FetchResponseError と、fetch 自体の reject。
 * クラスを import すると E2E で差し替えた OAuth クライアントと食い違い、
 * 本番の圧縮ではクラス名も当てにならないので、持っている値で見分ける。
 */
export type FailureKind = 'offline' | 'unavailable' | 'rejected' | 'auth' | 'unknown';

const NETWORK_TEXT =
	/failed to fetch|load failed|networkerror|network request failed|fetch failed|network error|err_network|err_connection/i;

type Node = Record<string, unknown> & { message?: unknown; name?: unknown };

/** エラーと、その `cause` の連なり。 */
export function errorChain(error: unknown): Node[] {
	const nodes: Node[] = [];
	let current: unknown = error;
	// cause を循環して持つエラーで止まらないよう、深さを区切る。
	for (let depth = 0; depth < 6 && current && typeof current === 'object'; depth++) {
		nodes.push(current as Node);
		current = (current as { cause?: unknown }).cause;
	}
	return nodes;
}

function httpStatus(node: Node): number | undefined {
	// XRPCError は status、FetchError は statusCode。XRPC の 1（Unknown）は応答が無かった印で、
	// HTTP のステータスではない。
	for (const key of ['status', 'statusCode'] as const) {
		const value = node[key];
		if (typeof value === 'number' && value >= 100 && value < 600) return value;
	}
	return undefined;
}

function isNetworkFailure(node: Node): boolean {
	const name = typeof node.name === 'string' ? node.name : '';
	if (name === 'AbortError' || name === 'TimeoutError') return true;
	const message = typeof node.message === 'string' ? node.message : '';
	return NETWORK_TEXT.test(message) || (node instanceof TypeError && /fetch/i.test(message));
}

function isAuthFailure(node: Node): boolean {
	// OAuthResponseError は OAuth の error コードを持つ。
	if (node.error === 'invalid_grant' || node.error === 'invalid_token') return true;
	// TokenRefreshError / TokenRevokedError / TokenInvalidError は sub を持つ。
	// 通信だけが落ちた更新は、これらに包まれず fetch の失敗がそのまま届く。
	return typeof node.sub === 'string' && node instanceof Error && httpStatus(node) === undefined;
}

/** 更新の拒否や失効など、やり直しても通らない認証の失敗を含むか。 */
export function hasAuthFailure(error: unknown): boolean {
	return errorChain(error).some(isAuthFailure);
}

export function isOffline(): boolean {
	return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function classifyFailure(error: unknown): FailureKind {
	// onLine が false なのは、ほぼ確実に端末がオフラインのとき。true は当てにならない。
	if (isOffline()) return 'offline';
	const nodes = errorChain(error);
	if (nodes.some(isNetworkFailure)) return 'unavailable';
	if (nodes.some(isAuthFailure)) return 'auth';
	const status = nodes.map(httpStatus).find((value) => value !== undefined);
	if (status === undefined) return 'unknown';
	if (status === 401) return 'auth';
	if (status === 408 || status === 429 || status >= 500) return 'unavailable';
	if (status >= 400) return 'rejected';
	return 'unknown';
}
