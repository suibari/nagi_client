// 計測用：外部取得を1回目だけ本物で行い、2回目以降はメモリから返す（スパイク専用）。
// 2回目以降の要求はI/O待ちがほぼ無くなるため、所要時間 ≒ CPU時間として比べられる。
// 期間外で本番にデータが無いふりかえり・おみくじだけは固定データを返す。
import { FIXTURES } from './fixtures.js';

type Cached = { status: number; headers: [string, string][]; body: ArrayBuffer };
const memo = new Map<string, Cached>();

export function installMemoFetch(intercept?: (url: string) => Promise<Response> | undefined) {
	const real = globalThis.fetch.bind(globalThis);
	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
		const intercepted = intercept?.(url);
		if (intercepted) return intercepted;
		const u = new URL(url);
		if (u.origin === 'https://nagi-api.suibari.com' && u.pathname.startsWith('/xrpc/')) {
			const fixture = FIXTURES[u.pathname.slice('/xrpc/'.length)];
			if (fixture) return Response.json(fixture);
		}
		const hit = memo.get(url);
		if (hit) return new Response(hit.body.slice(0), { status: hit.status, headers: hit.headers });
		const res = await real(input as RequestInfo, init);
		const body = await res.arrayBuffer();
		memo.set(url, { status: res.status, headers: [...res.headers], body });
		return new Response(body.slice(0), { status: res.status, headers: res.headers });
	}) as typeof fetch;
}
