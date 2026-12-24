import { Worker } from 'node:worker_threads';
import type { RenderJob, RenderResult, Runner } from './pool.js';
import type { WorkerReply } from './render-worker.js';

/**
 * 1つのworker threadで1枚ずつ描く。描画がhardLimitMsを超えたら（外部の取得が戻らない等）
 * threadを作り直す。普段の打ち切りはプール側のdeadlineで、こちらは枠を取り戻すための最後の手段。
 */
export function createThreadRunner(workerUrl: URL, hardLimitMs: number): Runner {
	let worker = spawn();
	let nextId = 1;
	let current:
		| {
				id: number;
				resolve(value: RenderResult): void;
				reject(error: Error): void;
				timer: NodeJS.Timeout;
		  }
		| undefined;
	let closed = false;

	function spawn() {
		const created = new Worker(workerUrl);
		created.on('message', (reply: WorkerReply) => {
			if (!current || reply.id !== current.id) return;
			const { resolve, reject, timer } = current;
			current = undefined;
			clearTimeout(timer);
			if (reply.result) resolve(reply.result);
			else reject(new Error(reply.error ?? 'render failed'));
		});
		created.on('error', (error) => fail(error));
		created.on('exit', (code) => {
			if (created !== worker || closed) return;
			fail(new Error(`render worker exited with ${code}`));
			worker = spawn();
		});
		return created;
	}

	function fail(error: Error) {
		if (!current) return;
		const { reject, timer } = current;
		current = undefined;
		clearTimeout(timer);
		reject(error);
	}

	return {
		run(job: RenderJob) {
			if (current) return Promise.reject(new Error('runner is busy'));
			return new Promise<RenderResult>((resolve, reject) => {
				const id = nextId++;
				const timer = setTimeout(() => {
					fail(new Error(`render exceeded ${hardLimitMs}ms`));
					void worker.terminate();
				}, hardLimitMs);
				current = { id, resolve, reject, timer };
				worker.postMessage({ id, job });
			});
		},
		async close() {
			closed = true;
			fail(new Error('runner closed'));
			await worker.terminate();
		},
	};
}
