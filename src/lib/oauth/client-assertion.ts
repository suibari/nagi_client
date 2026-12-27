import { FetchRequestError } from '@atproto/oauth-client-browser';
import { markOAuthStage } from './diagnostics';

/** RFC 7523。認可サーバーへの要求の本文に、署名と一緒に入れる。 */
export const CLIENT_ASSERTION_TYPE = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';

/** 公開クライアントとして受け付けた認可サーバーを、署名を付けずに送る相手として覚える長さ。 */
export const PUBLIC_CLIENT_MEMORY_MS = 10 * 60_000;
const ASSERTION_TIMEOUT_MS = 10_000;

export type ClientAssertionFetchOptions = {
	clientId: string;
	/** AppView の署名の口（API-49）。 */
	assertionUrl: string;
	fetch?: typeof globalThis.fetch;
	now?: () => number;
};

type Assertion = { type: string; value: string };

const isFormBody = (request: Request) =>
	request.method === 'POST' &&
	(request.headers.get('content-type') ?? '')
		.toLowerCase()
		.startsWith('application/x-www-form-urlencoded');

/** 公開クライアントに資格を送った、または資格が要るのに無かった、という拒否（AUTH-25）。 */
async function rejectsClientAuth(response: Response): Promise<boolean> {
	if (response.status !== 400 && response.status !== 401) return false;
	try {
		const body = (await response.clone().json()) as { error?: unknown } | null;
		return body?.error === 'invalid_client';
	} catch {
		return false;
	}
}

/**
 * AUTH-24: SDK は公開クライアントのまま動かし、認可サーバーへの要求（PAR・トークン・失効）にだけ
 * AppView で得た署名を足す。SDK は公開クライアントのとき、それらの本文にだけ client_id を入れる。
 * DPoP の証明は SDK がこの fetch の外で付けるので、本文を書き換えても証明は変わらない。
 */
export function createClientAssertionFetch(
	options: ClientAssertionFetchOptions,
): typeof globalThis.fetch {
	const { clientId, assertionUrl } = options;
	const send = (request: Request) => (options.fetch ?? globalThis.fetch)(request);
	const now = options.now ?? Date.now;
	const publicUntil = new Map<string, number>();

	async function requestAssertion(endpoint: string): Promise<Assertion> {
		const request = new Request(assertionUrl, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ endpoint }),
			signal: AbortSignal.timeout(ASSERTION_TIMEOUT_MS),
		});
		// 失敗は署名の口を宛先にしたエラーで投げる（AUTH-26）。SDK はこれを包み直さないので、
		// 失敗の表示は Nagi のサーバーを名指しし（UI-26）、更新は一時的な失敗として扱われる（AUTH-23）。
		let response: Response;
		try {
			response = await send(request.clone());
		} catch (cause) {
			throw new FetchRequestError(request, undefined, undefined, { cause });
		}
		if (!response.ok) {
			await response.body?.cancel();
			throw new FetchRequestError(
				request,
				response.status,
				`Client assertion request failed (${response.status})`,
			);
		}
		const body = (await response.json().catch(() => null)) as {
			clientAssertionType?: unknown;
			clientAssertion?: unknown;
		} | null;
		if (
			body?.clientAssertionType !== CLIENT_ASSERTION_TYPE ||
			typeof body.clientAssertion !== 'string'
		) {
			throw new FetchRequestError(request, 502, 'Invalid client assertion response');
		}
		return { type: body.clientAssertionType, value: body.clientAssertion };
	}

	const fetchAssertion = (endpoint: string) =>
		requestAssertion(endpoint).catch((error: unknown) => {
			throw markOAuthStage(error, 'assertion');
		});

	const rebuild = (request: Request, body: string) =>
		new Request(request.url, {
			method: request.method,
			headers: request.headers,
			body,
			signal: request.signal,
		});

	async function signed(request: Request, body: string): Promise<Response> {
		const params = new URLSearchParams(body);
		const assertion = await fetchAssertion(request.url);
		params.set('client_assertion_type', assertion.type);
		params.set('client_assertion', assertion.value);
		return send(rebuild(request, params.toString()));
	}

	return async function clientAssertionFetch(input, init) {
		const request =
			input instanceof Request && init === undefined ? input : new Request(input, init);
		if (!isFormBody(request)) return send(request);
		const body = await request.clone().text();
		const params = new URLSearchParams(body);
		if (params.get('client_id') !== clientId || params.has('client_assertion')) {
			return send(request);
		}

		const issuer = new URL(request.url).origin;
		const preferUnsigned = (publicUntil.get(issuer) ?? 0) > now();
		const first = preferUnsigned ? await send(rebuild(request, body)) : await signed(request, body);
		if (!(await rejectsClientAuth(first))) return first;

		// 認可サーバーが切り替え前の metadata を覚えている（または覚えが切り替わった）。どちらの実装も、
		// クライアント認証の失敗では更新のトークンを消費しないので、反対の形で1回だけ送り直す。
		let second: Response;
		try {
			second = preferUnsigned ? await signed(request, body) : await send(rebuild(request, body));
		} catch {
			return first;
		}
		if (!second.ok) {
			await second.body?.cancel();
			return first;
		}
		await first.body?.cancel();
		// Tranquil は認可コードの交換だけ、コードを消費してからクライアント認証を確かめる。
		// PAR で公開クライアントと分かったら、直後の交換で署名を付けないよう覚えておく。
		if (preferUnsigned) publicUntil.delete(issuer);
		else publicUntil.set(issuer, now() + PUBLIC_CLIENT_MEMORY_MS);
		return second;
	};
}
