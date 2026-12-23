// /api/spa のメタ差し替え（文字列処理）だけの CPU を測る。shell の取得は含めない。
import { readFileSync } from 'node:fs';
import { withPostCardMeta, withProfileCardMeta } from '../../src/lib/og/html.js';
const shell = readFileSync(new URL('../../../build/200.html', import.meta.url), 'utf8');
const D = 'did:plc:uixgxpiqf4i63p6rgpu7ytmx';
for (const [name, fn] of [
	['profile', () => withProfileCardMeta(shell, D, 'ja')],
	['post', () => withPostCardMeta(shell, D, '3n5dvft437r2z', 'post', 'ja')],
] as const) {
	for (let i = 0; i < 50; i++) fn(); // 最適化前の初回を除くための予熱
	const xs: number[] = [];
	for (let i = 0; i < 200; i++) {
		const t = process.cpuUsage();
		fn();
		const c = process.cpuUsage(t);
		xs.push((c.user + c.system) / 1000);
	}
	xs.sort((a, b) => a - b);
	const t0 = process.cpuUsage();
	fn();
	console.log(
		`${name}: shell ${shell.length}B  cpu median ${xs[100].toFixed(3)}ms p99 ${xs[198].toFixed(3)}ms`,
	);
}
