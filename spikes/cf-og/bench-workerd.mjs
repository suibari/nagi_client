// wrangler dev（ローカル workerd）に同じ要求を送る。2回目以降は外部取得がメモリから返るので、所要時間 ≒ CPU。
import { mkdirSync, writeFileSync } from 'node:fs';
import { CASES, N, OUT, SPA_CASES, stats } from './cases.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:8799';
mkdirSync(`${OUT}/workerd`, { recursive: true });
const rows = [];
for (const [name, path] of [...CASES, ...SPA_CASES]) {
	const once = async () => {
		const t0 = performance.now();
		const res = await fetch(base + path, { redirect: 'manual' });
		const body = new Uint8Array(await res.arrayBuffer());
		return { res, body, wall: performance.now() - t0 };
	};
	const cold = await once();
	const wall = [];
	let last = cold;
	for (let i = 0; i < N; i++) {
		last = await once();
		wall.push(last.wall);
	}
	if (last.res.headers.get('content-type')?.startsWith('image/png'))
		writeFileSync(`${OUT}/workerd/${name}.png`, last.body);
	else writeFileSync(`${OUT}/workerd/${name}.html`, last.body);
	rows.push({
		name,
		status: last.res.status,
		bytes: last.body.length,
		coldWall: Math.round(cold.wall),
		warmWall: stats(wall),
	});
}
writeFileSync(`${OUT}/workerd.json`, JSON.stringify(rows, null, 2));
for (const r of rows)
	console.log(
		`${r.name.padEnd(12)} ${r.status} ${String(r.bytes).padStart(7)}B cold ${r.coldWall}ms  warm wall med ${r.warmWall.median.toFixed(0)} p90 ${r.warmWall.p90.toFixed(0)} ms`,
	);
