import { parentPort } from 'node:worker_threads';
import { CARD_HANDLERS } from './cards/index.js';
import type { RenderJob, RenderResult } from './pool.js';

export type WorkerRequest = { id: number; job: RenderJob };
export type WorkerReply = { id: number; result?: RenderResult; error?: string };

/** カードの関数（Vercelの req/res 形）を、応答を写し取る response で呼ぶ。 */
async function render(job: RenderJob): Promise<RenderResult> {
	let status = 200;
	const headers = new Map<string, string>();
	let body: Uint8Array | undefined;
	const response = {
		status(code: number) {
			status = code;
			return response;
		},
		setHeader(name: string, value: string) {
			headers.set(name.toLowerCase(), value);
		},
		end(chunk?: Uint8Array) {
			body = chunk;
		},
	};
	await CARD_HANDLERS[job.card]({ method: job.method, query: job.query }, response);
	return { status, headers: [...headers], body };
}

parentPort?.on('message', async ({ id, job }: WorkerRequest) => {
	try {
		const result = await render(job);
		const transfer = result.body ? [result.body.buffer as ArrayBuffer] : [];
		parentPort!.postMessage({ id, result } satisfies WorkerReply, transfer);
	} catch (error) {
		parentPort!.postMessage({ id, error: String(error) } satisfies WorkerReply);
	}
});
