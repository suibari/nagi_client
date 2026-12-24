import type { CardName } from './card-names.js';

export type RenderJob = {
	card: CardName;
	method: 'GET' | 'HEAD';
	query: Record<string, string | string[]>;
};

export type RenderResult = {
	status: number;
	headers: [string, string][];
	body?: Uint8Array;
};

/** 描画を1枚ずつ受け持つ枠。workerの外でも差し替えて試せるように分けてある。 */
export type Runner = {
	run(job: RenderJob): Promise<RenderResult>;
	close(): Promise<void>;
};

export type Outcome = 'rendered' | 'queue_full' | 'timeout' | 'worker_error';

export type Settled = {
	outcome: Outcome;
	result?: RenderResult;
	/** 受け付けてから描画を始めるまで。始まらなかったときは受け付けてから終わるまで。 */
	waitMs: number;
	/** 描画にかかった時間。終わる前に返したときは undefined。 */
	renderMs?: number;
};

export type PoolOptions = {
	concurrency: number;
	queueMax: number;
	deadlineMs: number;
	createRunner: () => Runner;
	now?: () => number;
};

type Pending = {
	job: RenderJob;
	acceptedAt: number;
	settled: boolean;
	timer: ReturnType<typeof setTimeout>;
	resolve(value: Settled): void;
};

const SAMPLE_SIZE = 500;

/**
 * 同時に描く枚数を concurrency までに抑え、溢れた分を待たせる。
 * 待ちが queueMax に達したら受け付けず、受け付けてから deadlineMs を過ぎたら描画の途中でも諦めて返す。
 * 諦めた描画は枠の中で最後まで続き（satori は途中で止められない）、結果は捨てる。
 */
export class RenderPool {
	private readonly idle: Runner[] = [];
	private readonly runners: Runner[] = [];
	private readonly queue: Pending[] = [];
	private readonly now: () => number;
	private readonly renderSamples: number[] = [];
	private readonly counts: Record<Outcome, number> = {
		rendered: 0,
		queue_full: 0,
		timeout: 0,
		worker_error: 0,
	};
	private maxQueued = 0;

	constructor(private readonly options: PoolOptions) {
		this.now = options.now ?? Date.now;
		for (let i = 0; i < options.concurrency; i += 1) {
			const runner = options.createRunner();
			this.runners.push(runner);
			this.idle.push(runner);
		}
	}

	submit(job: RenderJob): Promise<Settled> {
		const acceptedAt = this.now();
		if (this.idle.length === 0 && this.queue.length >= this.options.queueMax) {
			this.counts.queue_full += 1;
			return Promise.resolve({ outcome: 'queue_full', waitMs: 0 });
		}
		return new Promise<Settled>((resolve) => {
			const pending: Pending = {
				job,
				acceptedAt,
				settled: false,
				resolve,
				timer: setTimeout(() => {
					if (pending.settled) return;
					this.settle(pending, { outcome: 'timeout', waitMs: this.now() - acceptedAt });
					const index = this.queue.indexOf(pending);
					if (index >= 0) this.queue.splice(index, 1);
				}, this.options.deadlineMs),
			};
			this.queue.push(pending);
			this.maxQueued = Math.max(this.maxQueued, this.queue.length);
			this.pump();
		});
	}

	stats() {
		const sorted = [...this.renderSamples].sort((a, b) => a - b);
		const at = (q: number) =>
			sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : null;
		return {
			concurrency: this.options.concurrency,
			queueMax: this.options.queueMax,
			deadlineMs: this.options.deadlineMs,
			busy: this.runners.length - this.idle.length,
			queued: this.queue.length,
			maxQueued: this.maxQueued,
			counts: { ...this.counts },
			renderMs: { samples: sorted.length, p50: at(0.5), p90: at(0.9), max: sorted.at(-1) ?? null },
		};
	}

	async close() {
		for (const pending of this.queue.splice(0)) {
			this.settle(pending, { outcome: 'worker_error', waitMs: this.now() - pending.acceptedAt });
		}
		await Promise.all(this.runners.map((runner) => runner.close()));
	}

	private settle(pending: Pending, value: Settled) {
		pending.settled = true;
		clearTimeout(pending.timer);
		this.counts[value.outcome] += 1;
		pending.resolve(value);
	}

	private pump() {
		while (this.idle.length > 0 && this.queue.length > 0) {
			const pending = this.queue.shift()!;
			const runner = this.idle.pop()!;
			const startedAt = this.now();
			const waitMs = startedAt - pending.acceptedAt;
			runner
				.run(pending.job)
				.then(
					(result) => {
						const renderMs = this.now() - startedAt;
						this.renderSamples.push(renderMs);
						if (this.renderSamples.length > SAMPLE_SIZE) this.renderSamples.shift();
						if (!pending.settled)
							this.settle(pending, { outcome: 'rendered', result, waitMs, renderMs });
					},
					() => {
						if (!pending.settled) this.settle(pending, { outcome: 'worker_error', waitMs });
					},
				)
				.finally(() => {
					this.idle.push(runner);
					this.pump();
				});
		}
	}
}
