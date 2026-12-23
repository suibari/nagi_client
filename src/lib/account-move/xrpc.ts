/** AUTH-16 の手順で使う、依存を持たない XRPC の呼び出し。 */

export class XrpcError extends Error {
	constructor(
		readonly status: number,
		readonly error: string | undefined,
		message: string,
		readonly retryAfterMs?: number,
	) {
		super(message);
		this.name = 'XrpcError';
	}
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

type Body = { json: unknown } | { bytes: Uint8Array | Blob; encoding: string };

export type CallOptions = {
	params?: Record<string, string | number | undefined>;
	body?: Body;
	token?: string;
	signal?: AbortSignal;
	/** 応答を JSON でなくバイト列として受け取る（getRepo・getBlob）。 */
	binary?: boolean;
};

export type BinaryResponse = { bytes: Uint8Array; contentType: string };

function retryAfter(headers: Headers): number | undefined {
	const value = headers.get('retry-after');
	if (!value) return undefined;
	const seconds = Number(value);
	if (Number.isFinite(seconds)) return Math.max(0, seconds) * 1000;
	const date = Date.parse(value);
	return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

export function createXrpc(fetchImpl: FetchLike = (input, init) => fetch(input, init)) {
	async function call<T>(service: string, nsid: string, options: CallOptions = {}): Promise<T> {
		const url = new URL(`/xrpc/${nsid}`, service);
		for (const [key, value] of Object.entries(options.params ?? {}))
			if (value !== undefined) url.searchParams.set(key, String(value));
		const headers: Record<string, string> = {};
		if (options.token) headers.authorization = `Bearer ${options.token}`;
		let body: BodyInit | undefined;
		if (options.body && 'json' in options.body) {
			headers['content-type'] = 'application/json';
			body = JSON.stringify(options.body.json);
		} else if (options.body) {
			headers['content-type'] = options.body.encoding;
			body = options.body.bytes as BodyInit;
		}
		let response: Response;
		try {
			response = await fetchImpl(url.toString(), {
				method: options.body ? 'POST' : 'GET',
				headers,
				body,
				signal: options.signal,
			});
		} catch (cause) {
			if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
			throw new XrpcError(0, 'NetworkError', `${nsid}: network error`);
		}
		if (!response.ok) {
			const detail = (await response.json().catch(() => ({}))) as {
				error?: string;
				message?: string;
			};
			throw new XrpcError(
				response.status,
				detail.error,
				detail.message ?? `${nsid} failed (${response.status})`,
				response.status === 429 ? retryAfter(response.headers) : undefined,
			);
		}
		if (options.binary) {
			const bytes = new Uint8Array(await response.arrayBuffer());
			return {
				bytes,
				contentType: response.headers.get('content-type') ?? 'application/octet-stream',
			} as T;
		}
		const text = await response.text();
		return (text ? JSON.parse(text) : {}) as T;
	}
	return { call };
}

export type Xrpc = ReturnType<typeof createXrpc>;
