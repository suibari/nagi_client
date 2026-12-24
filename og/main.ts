import { createOgServer } from './server.js';
import { createThreadRunner } from './thread-runner.js';

function integer(name: string, fallback: number, min: number, max: number) {
	const raw = process.env[name];
	if (raw === undefined || raw === '') return fallback;
	const value = Number(raw);
	if (!Number.isInteger(value) || value < min || value > max) {
		throw new Error(`${name} must be an integer between ${min} and ${max}`);
	}
	return value;
}

const key = process.env.NAGI_OG_KEY ?? '';
if (key.length < 32) throw new Error('NAGI_OG_KEY must be at least 32 characters');

const host = process.env.NAGI_OG_HOST || '127.0.0.1';
const port = integer('NAGI_OG_PORT', 8790, 1, 65_535);
const deadlineMs = integer('NAGI_OG_DEADLINE_MS', 4_500, 500, 30_000);
const hardLimitMs = integer('NAGI_OG_HARD_LIMIT_MS', 30_000, deadlineMs, 120_000);
const workerUrl = new URL('./render-worker.js', import.meta.url);

const { server, close } = createOgServer(
	{
		key,
		concurrency: integer('NAGI_OG_CONCURRENCY', 2, 1, 16),
		queueMax: integer('NAGI_OG_QUEUE_MAX', 16, 0, 1_000),
		deadlineMs,
	},
	() => createThreadRunner(workerUrl, hardLimitMs),
);

server.listen(port, host, () => console.log(`nagi-og listening on http://${host}:${port}`));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
	process.once(signal, () => {
		void close().finally(() => process.exit(0));
	});
}
