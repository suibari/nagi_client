// Node（現行）と workerd（移植）の PNG を画素で比べる。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { CASES, OUT } from './cases.mjs';

mkdirSync(`${OUT}/diff`, { recursive: true });
for (const [name] of CASES) {
	const a = PNG.sync.read(readFileSync(`${OUT}/node/${name}.png`));
	const b = PNG.sync.read(readFileSync(`${OUT}/workerd/${name}.png`));
	if (a.width !== b.width || a.height !== b.height) {
		console.log(name, 'size differs', a.width, a.height, b.width, b.height);
		continue;
	}
	const diff = new PNG({ width: a.width, height: a.height });
	const strict = pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0 });
	const loose = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 });
	let maxDelta = 0;
	for (let i = 0; i < a.data.length; i++)
		maxDelta = Math.max(maxDelta, Math.abs(a.data[i] - b.data[i]));
	writeFileSync(`${OUT}/diff/${name}.png`, PNG.sync.write(diff));
	const total = a.width * a.height;
	console.log(
		`${name.padEnd(12)} ${a.width}x${a.height}  differing px (exact) ${strict} (${((strict / total) * 100).toFixed(3)}%)  perceptible(th0.1) ${loose} (${((loose / total) * 100).toFixed(3)}%)  max channel delta ${maxDelta}`,
	);
}
