// 現行（Vercel の Node 関数と同じ @vercel/og の Node 版）での基準値を取る。
import adventCard from '../../api/advent-card.js';
import omikujiCard from '../../api/omikuji-card.js';
import postCard from '../../api/post-card.js';
import profileCard from '../../api/profile-card.js';
import wrappedCard from '../../api/wrapped-card.js';
import { runVercelHandler } from './adapter.js';
import { installMemoFetch } from './memo-fetch.js';
// @ts-ignore
import { CASES, N, OUT, stats } from './cases.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const handlers: Record<string, any> = {
	'profile-card': profileCard,
	'post-card': postCard,
	'advent-card': adventCard,
	'wrapped-card': wrappedCard,
	'omikuji-card': omikujiCard,
};
installMemoFetch();
mkdirSync(`${OUT}/node`, { recursive: true });
const rows: any[] = [];
for (const [name, path] of CASES) {
	const url = new URL(path, 'https://nagi.suibari.com');
	const handler = handlers[url.pathname.slice('/api/'.length)];
	const once = async () => {
		const c0 = process.cpuUsage();
		const t0 = performance.now();
		const res = await runVercelHandler(handler, new Request(url));
		const body = new Uint8Array(await res.arrayBuffer());
		const t1 = performance.now();
		const c = process.cpuUsage(c0);
		return { res, body, wall: t1 - t0, cpu: (c.user + c.system) / 1000 };
	};
	const cold = await once(); // 外部取得あり（初回）
	const wall: number[] = [];
	const cpu: number[] = [];
	let last = cold;
	for (let i = 0; i < N; i++) {
		last = await once();
		wall.push(last.wall);
		cpu.push(last.cpu);
	}
	writeFileSync(`${OUT}/node/${name}.png`, last.body);
	rows.push({
		name,
		status: last.res.status,
		bytes: last.body.length,
		coldWall: Math.round(cold.wall),
		warmWall: stats(wall),
		warmCpu: stats(cpu),
	});
}
writeFileSync(`${OUT}/node.json`, JSON.stringify(rows, null, 2));
for (const r of rows)
	console.log(
		`${r.name.padEnd(12)} ${r.status} ${String(r.bytes).padStart(7)}B cold ${r.coldWall}ms  warm wall med ${r.warmWall.median.toFixed(0)} p90 ${r.warmWall.p90.toFixed(0)}  cpu med ${r.warmCpu.median.toFixed(0)} p90 ${r.warmCpu.p90.toFixed(0)} ms`,
	);
