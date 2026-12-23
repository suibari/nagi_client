// Vercel の Node 関数（req.query / res.setHeader）を fetch ハンドラに包む（スパイク専用）。
type Handler = (req: any, res: any) => unknown;

export async function runVercelHandler(handler: Handler, request: Request): Promise<Response> {
	const url = new URL(request.url);
	const query: Record<string, string | string[]> = {};
	for (const [k, v] of url.searchParams) {
		const prev = query[k];
		query[k] = prev === undefined ? v : ([] as string[]).concat(prev, v);
	}
	let status = 200;
	const headers = new Headers();
	let body: BodyInit | null = null;
	const res = {
		status(code: number) {
			status = code;
			return res;
		},
		setHeader(name: string, value: string) {
			headers.set(name, value);
		},
		end(chunk?: Uint8Array) {
			body = (chunk ?? null) as BodyInit | null;
		},
		send(text: string) {
			body = text;
		},
		redirect(code: number, location: string) {
			status = code;
			headers.set('Location', location);
		},
	};
	await handler({ method: request.method, query }, res);
	return new Response(body, { status, headers });
}
