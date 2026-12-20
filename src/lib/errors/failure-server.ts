import { APPVIEW_DID } from '$lib/post/appview-uri';
import { BLUESKY_ENTRYWAY_URL, NAGI_SIGNUP_URL } from '$lib/oauth/signup-hosts';
import { errorChain } from './failure-kind';

/**
 * 接続できなかったサーバー（UI-24）。初見向けの文言では「PDS」と書かないが、
 * 詳細なエラーでは切り分けのために名指しする（オーナー判断、2026-12-20）。
 */
export type FailureServer =
	{ kind: 'nagi' } | { kind: 'bluesky'; host: string } | { kind: 'user'; host: string };

/**
 * 操作ごとの接続先。エラーから宛先が分からないときにだけ使う。
 * 関数は失敗したときに評価する（ログイン中のアカウントなど、その時点の値を使うため）。
 */
export type FailureServerHint = FailureServer | null | ((error: unknown) => FailureServer | null);

export const NAGI_SERVER: FailureServer = { kind: 'nagi' };

const hostOf = (url: string): string | null => {
	try {
		return new URL(url).host || null;
	} catch {
		return null;
	}
};

const NAGI_HOSTS = new Set([hostOf(NAGI_SIGNUP_URL), APPVIEW_DID.slice('did:web:'.length)]);

const isNagiHost = (host: string) =>
	NAGI_HOSTS.has(host) || host === 'nagi.nexus' || host.endsWith('.nagi.nexus');

const isBlueskyHost = (host: string) =>
	host === 'bsky.social' ||
	host === 'plc.directory' ||
	host === 'bsky.app' ||
	host.endsWith('.bsky.app') ||
	host.endsWith('.bsky.network');

/** ホスト名を、名指しする相手に振り分ける。 */
export function serverForHost(host: string | null | undefined): FailureServer | null {
	if (!host) return null;
	const name = host.toLowerCase();
	if (isNagiHost(name)) return NAGI_SERVER;
	if (isBlueskyHost(name)) return { kind: 'bluesky', host: name };
	return { kind: 'user', host: name };
}

export const serverForUrl = (url: string): FailureServer | null => serverForHost(hostOf(url));

/**
 * 失敗した要求の宛先のホスト名。ライブラリのエラーは、要求を `request`（FetchRequestError）、
 * 応答を `response`（FetchResponseError・OAuthResponseError）、または `cause` の Request に持つ。
 */
export function failedRequestHost(error: unknown): string | null {
	for (const node of errorChain(error)) {
		const { request, response } = node as {
			request?: { url?: unknown };
			response?: { url?: unknown };
		};
		for (const url of [
			request?.url,
			response?.url,
			typeof Request !== 'undefined' && node instanceof Request ? node.url : undefined,
		]) {
			// 相対URLなどは宛先として使わない。
			const host = typeof url === 'string' && url ? hostOf(url) : null;
			if (host) return host;
		}
	}
	return null;
}

/** 経由した PDS が、AppView に届かなかったと答えたときのコード（@atproto/xrpc-server）。 */
const UPSTREAM_CODES: readonly unknown[] = ['UpstreamFailure', 'UpstreamTimeout'];

/**
 * AppView の応答の失敗。ログイン中は利用者の PDS を経由するので、5xx・429 が PDS と
 * AppView のどちらのものか決めきれない。経由先に届かなかったと分かるときだけ Nagi を名指す。
 */
function appviewServer(node: Record<string, unknown>): FailureServer | null {
	if (node.viaPds !== true || UPSTREAM_CODES.includes(node.code)) return NAGI_SERVER;
	return null;
}

/** 接続できなかったサーバーを、エラーが持つ宛先 → 操作ごとの接続先の順に決める。 */
export function resolveFailureServer(
	error: unknown,
	hint: FailureServerHint = null,
): FailureServer | null {
	const api = errorChain(error).find(
		(node) => node.name === 'ApiRequestError' && typeof node.status === 'number',
	);
	if (api) return appviewServer(api);
	const host = failedRequestHost(error);
	if (host) return serverForHost(host);
	return typeof hint === 'function' ? hint(error) : hint;
}

const IDENTITY_FAILURE = /^Failed to resolve identity: (?!did:)/;

/**
 * ログイン・登録・権限の更新など、認可の開始の接続先。ハンドルの解決はライブラリが
 * 素の fetch で行い宛先を残さないので、解決に失敗したときは解決先（bsky.social）を名指す。
 * DID の文書や認可サーバーの取得は宛先を残すので、エラーから分かる。
 */
export const authStartServer: FailureServerHint = (error) =>
	errorChain(error).some(
		(node) => typeof node.message === 'string' && IDENTITY_FAILURE.test(node.message),
	)
		? serverForUrl(BLUESKY_ENTRYWAY_URL)
		: null;
