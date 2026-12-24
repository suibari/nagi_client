import { renderSpa, type SpaQuery } from './_spa-shell.js';

type FunctionRequest = {
	method?: string;
	query: SpaQuery;
};

type FunctionResponse = {
	status(code: number): FunctionResponse;
	setHeader(name: string, value: string): void;
	send(body: string): void;
	end(): void;
};

function shellUrl() {
	const env = (
		globalThis as typeof globalThis & {
			process?: { env?: Record<string, string | undefined> };
		}
	).process?.env;
	if (env?.VERCEL_URL) return `https://${env.VERCEL_URL}/200`;
	// `vercel dev` だけのフォールバック。デプロイ環境では信頼済みの VERCEL_URL を必ず使い、
	// 外部入力の Host ヘッダーを fetch 先にしない（SSRF 防止）。
	if (env?.NODE_ENV !== 'production') return 'http://127.0.0.1:3000/200';
	return 'https://nagi.suibari.com/200';
}

export default async function handler(request: FunctionRequest, response: FunctionResponse) {
	const rendered = await renderSpa(request.method, request.query, () =>
		fetch(shellUrl(), { headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(5_000) }),
	);
	rendered.headers.forEach((value, name) => response.setHeader(name, value));
	response.status(rendered.status);
	if (rendered.body === null) return response.end();
	return response.send(await rendered.text());
}
