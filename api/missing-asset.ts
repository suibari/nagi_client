type FunctionRequest = { method?: string };

type FunctionResponse = {
	status(code: number): FunctionResponse;
	setHeader(name: string, value: string): void;
	end(): void;
};

/**
 * `/_app/immutable/` に無いファイルへの要求（vercel.json の rewrite で、ファイルが無いときだけ来る）。
 * Vercel の既定の404には vercel.json の長期キャッシュのヘッダーが付き、前段の Cloudflare が
 * 404 を1年間保持してしまう（#457）。デプロイの切り替わりの一瞬に存在しないことがあるだけなので、
 * どこにも保存させない。
 */
export default function handler(request: FunctionRequest, response: FunctionResponse) {
	response.setHeader('Cache-Control', 'no-store');
	response.setHeader('CDN-Cache-Control', 'no-store');
	response.setHeader('Cloudflare-CDN-Cache-Control', 'no-store');
	response.setHeader('Content-Type', 'text/plain; charset=utf-8');
	response.status(request.method === 'GET' || request.method === 'HEAD' ? 404 : 405).end();
}
