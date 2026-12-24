// wrangler dev の inspector（workerd）に CDP でつなぎ、Worker の JS 実行の CPU 時間をサンプリングで測る。
// "(idle)" 以外のサンプル時間の合計を要求数で割る。inspector が付いた状態なので本番より重めに出る。
import { writeFileSync, mkdirSync } from 'node:fs';
import WebSocket from 'ws';
const base = process.argv[2] ?? 'http://127.0.0.1:8798';
const inspector = process.argv[3] ?? 'http://127.0.0.1:9230';
const N = Number(process.env.N ?? 50);
const D = 'did:plc:uixgxpiqf4i63p6rgpu7ytmx';
const ONLY = process.env.ONLY?.split(',');
const CASES_ALL = [
	['spa /profile', `/profile/${D}`],
	['spa /thread', `/thread/${D}/3n5dvft437r2z`],
	['spa /advent', '/advent?day=3'],
	['app /settings', '/settings/profile'],
	['blog article', `/blog/${D}/3n3o3mtwvcs2d`],
	['missing-asset', '/_app/immutable/entry/missing-deadbeef.js'],
	['404', '/no-such-page'],
	[
		'blob proxy',
		'/api/blob/did%3Aplc%3Auixgxpiqf4i63p6rgpu7ytmx/bafkreifj3ckabgb5ebnt3nfmd2yc3ksx5va4dzqmcwgco3624q6m2tun2q',
	],
	['card proxy', `/api/post-card?did=${D}&rkey=3n5dvft437r2z&kind=post`],
	['card fallback', '/api/post-card'],
];
const CASES = ONLY ? CASES_ALL.filter(([n]) => ONLY.includes(n)) : CASES_ALL;
const [{ webSocketDebuggerUrl }] = await (await fetch(`${inspector}/json`)).json();
// wrangler の inspector の中継は Origin ヘッダーが無い接続を受けない。
const ws = new WebSocket(webSocketDebuggerUrl, { headers: { Origin: inspector } });
await new Promise((r) => ws.once('open', r));
let id = 0;
const pending = new Map();
ws.on('message', (data) => {
	const m = JSON.parse(String(data));
	if (m.id && pending.has(m.id)) (pending.get(m.id)(m), pending.delete(m.id));
});
const send = (method, params = {}) =>
	new Promise((r) => {
		pending.set(++id, r);
		ws.send(JSON.stringify({ id, method, params }));
	});
await send('Profiler.enable');
await send('Profiler.setSamplingInterval', { interval: 50 });
const rows = [];
for (const [name, path] of CASES) {
	for (let i = 0; i < 5; i++)
		await (await fetch(base + path, { redirect: 'manual' })).arrayBuffer();
	await send('Profiler.start');
	const walls = [];
	let status;
	for (let i = 0; i < N; i++) {
		const t = performance.now();
		const r = await fetch(base + path, { redirect: 'manual' });
		await r.arrayBuffer();
		status = r.status;
		walls.push(performance.now() - t);
	}
	const { result } = await send('Profiler.stop');
	const p = result.profile;
	const byId = new Map(p.nodes.map((n) => [n.id, n.callFrame.functionName]));
	// (program) は JS 以外の処理（workerd 本体の I/O 処理や inspector の中継も入る）、
	// (garbage collector) は GC。本番の CPU 時間には JS と GC が入る。
	const cat = { js: 0, gc: 0, program: 0, idle: 0 };
	p.samples.forEach((s, i) => {
		const f = byId.get(s);
		const k =
			f === '(idle)'
				? 'idle'
				: f === '(program)'
					? 'program'
					: f === '(garbage collector)'
						? 'gc'
						: 'js';
		cat[k] += p.timeDeltas[i] ?? 0;
	});
	const busy = cat.js + cat.gc;
	// スクリプト別の内訳（wrangler dev が注入する中継 Worker と自分の Worker を分ける）。
	const byUrl = {};
	const urlOf = new Map(
		p.nodes.map((n) => [
			n.id,
			process.env.FN
				? `${n.callFrame.functionName}@${n.callFrame.url}:${n.callFrame.lineNumber}`
				: n.callFrame.url || n.callFrame.functionName,
		]),
	);
	p.samples.forEach((s, i) => {
		const u = urlOf.get(s);
		byUrl[u] = (byUrl[u] ?? 0) + (p.timeDeltas[i] ?? 0);
	});
	if (process.env.BREAKDOWN === name)
		console.log(
			Object.entries(byUrl)
				.sort((a, b) => b[1] - a[1])
				.slice(0, 12)
				.map(([u, t]) => `${(t / 1000 / N).toFixed(2)}ms ${u}`)
				.join('\n'),
		);
	walls.sort((a, b) => a - b);
	rows.push({
		name,
		status,
		cpuMsPerReq: busy / 1000 / N,
		jsMs: cat.js / 1000 / N,
		gcMs: cat.gc / 1000 / N,
		programMs: cat.program / 1000 / N,
		wallMedian: walls[N >> 1],
	});
}
ws.close();
mkdirSync(`${process.env.HOME}/.cache/cf532`, { recursive: true });
writeFileSync(`${process.env.HOME}/.cache/cf532/free-cpu.json`, JSON.stringify(rows, null, 2));
for (const r of rows)
	console.log(
		`${r.name.padEnd(14)} ${r.status}  JS+GC ${r.cpuMsPerReq.toFixed(2)} ms/req (js ${r.jsMs.toFixed(2)} gc ${r.gcMs.toFixed(2)})  (program) ${r.programMs.toFixed(2)}  wall median ${r.wallMedian.toFixed(1)} ms`,
	);
