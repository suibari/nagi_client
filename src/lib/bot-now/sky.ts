/**
 * UI-14 の空。時刻（JST）で色が変わり、太陽と月がドット絵で弧を描いて動き、夜は星が出る。
 * 空の色の節目は bot-tan.com のお部屋（bot-tan-room の timeBasedBackground.ts）と同じにして、
 * botたんの一日の見え方をそろえる。
 */

type Rgb = [number, number, number];
type Keyframe = { hour: number; colors: [Rgb, Rgb, Rgb] };

const KEYFRAMES: Keyframe[] = [
	{
		hour: 2,
		colors: [
			[5, 7, 10],
			[12, 21, 36],
			[7, 26, 29],
		],
	},
	{
		hour: 5,
		colors: [
			[42, 43, 77],
			[142, 111, 158],
			[255, 202, 140],
		],
	},
	{
		hour: 7.5,
		colors: [
			[255, 211, 182],
			[214, 228, 255],
			[168, 230, 207],
		],
	},
	{
		hour: 12,
		colors: [
			[58, 155, 213],
			[116, 192, 232],
			[155, 246, 255],
		],
	},
	{
		hour: 15.5,
		colors: [
			[93, 162, 213],
			[161, 195, 209],
			[249, 241, 240],
		],
	},
	{
		hour: 18,
		colors: [
			[74, 53, 79],
			[255, 126, 103],
			[255, 191, 105],
		],
	},
	{
		hour: 19.5,
		colors: [
			[27, 25, 71],
			[92, 42, 117],
			[179, 92, 117],
		],
	},
	{
		hour: 22,
		colors: [
			[11, 14, 20],
			[19, 34, 55],
			[13, 39, 41],
		],
	},
];

/** JST の時刻を小数の時（0〜24）で。 */
export function jstHour(now: Date = new Date()): number {
	const minutes = (now.getUTCHours() * 60 + now.getUTCMinutes() + 9 * 60) % (24 * 60);
	return minutes / 60 + now.getUTCSeconds() / 3600;
}

const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

/** 雨・雪の曇り空（UI-15）。輝度の灰色へ寄せて暗くし、色相の手がかりを少しだけ残す。 */
export function overcastColor([r, g, b]: Rgb): Rgb {
	const gray = 0.3 * r + 0.59 * g + 0.11 * b;
	return [r, g, b].map((v) => Math.round((v + (gray - v) * 0.7) * 0.65)) as Rgb;
}

/** その時刻の空の3色（上・中・下）。前後の節目を線形に補間する。overcast なら曇り空に寄せる。 */
export function skyColors(hour: number, overcast = false): [Rgb, Rgb, Rgb] {
	let start = KEYFRAMES[KEYFRAMES.length - 1];
	let end = KEYFRAMES[0];
	for (let i = 0; i < KEYFRAMES.length - 1; i++) {
		if (hour >= KEYFRAMES[i].hour && hour < KEYFRAMES[i + 1].hour) {
			start = KEYFRAMES[i];
			end = KEYFRAMES[i + 1];
			break;
		}
	}
	const span = (end.hour - start.hour + 24) % 24 || 24;
	const t = ((hour - start.hour + 24) % 24) / span;
	const colors = start.colors.map((from, i) =>
		from.map((value, c) => lerp(value, end.colors[i][c], t)),
	) as [Rgb, Rgb, Rgb];
	return overcast ? (colors.map(overcastColor) as [Rgb, Rgb, Rgb]) : colors;
}

/**
 * 空を段々の帯にした CSS グラデーション。なめらかに塗るとドット絵の中で浮くので、
 * bands 本の帯に区切ってから境目をくっきりさせる。
 */
export function skyGradient(hour: number, bands = 8, overcast = false): string {
	const [top, middle, bottom] = skyColors(hour, overcast);
	const stops: string[] = [];
	for (let i = 0; i < bands; i++) {
		const t = (i + 0.5) / bands;
		const [from, to, local] = t < 0.5 ? [top, middle, t * 2] : [middle, bottom, (t - 0.5) * 2];
		const color = `rgb(${from.map((v, c) => lerp(v, to[c], local)).join(', ')})`;
		stops.push(`${color} ${(i / bands) * 100}%`, `${color} ${((i + 1) / bands) * 100}%`);
	}
	return `linear-gradient(180deg, ${stops.join(', ')})`;
}

/** 星の見え方（0〜1）。20時〜4時は1、18〜20時と4〜6時で出入りする。 */
export function starOpacity(hour: number): number {
	if (hour >= 20 || hour < 4) return 1;
	if (hour >= 18) return (hour - 18) / 2;
	if (hour < 6) return (6 - hour) / 2;
	return 0;
}

export type SkyBody = { x: number; y: number };

/**
 * 空の中の位置。x は左端0〜右端1、y は上端0〜地平1。rise から set まで半円の弧を描く。
 * 地平の下にいる時間は null。
 */
function arc(hour: number, rise: number, set: number): SkyBody | null {
	const span = (set - rise + 24) % 24;
	const elapsed = (hour - rise + 24) % 24;
	if (elapsed > span) return null;
	const t = elapsed / span;
	return { x: t, y: 1 - Math.sin(Math.PI * t) };
}

/** 太陽は5時に昇り19時に沈む。 */
export const sunPosition = (hour: number) => arc(hour, 5, 19);
/** 月は18時に昇り翌6時に沈む（夕方と明け方は太陽と一緒に見える）。 */
export const moonPosition = (hour: number) => arc(hour, 18, 6);

export type Pixel = { x: number; y: number; color: string };

/** 太陽のドット絵（15x15）。縁を濃くし、四方に光の粒を置く。 */
export const SUN_SIZE = 15;
export const SUN_PIXELS: Pixel[] = (() => {
	const pixels: Pixel[] = [];
	const c = 7;
	for (let y = 0; y < SUN_SIZE; y++) {
		for (let x = 0; x < SUN_SIZE; x++) {
			const d = Math.hypot(x - c, y - c);
			if (d <= 3.2) pixels.push({ x, y, color: '#fff3b0' });
			else if (d <= 4.4) pixels.push({ x, y, color: '#ffc93c' });
			else if (d <= 5.2) pixels.push({ x, y, color: '#f39c1e' });
		}
	}
	const rays = [
		[7, 0],
		[7, 1],
		[7, 13],
		[7, 14],
		[0, 7],
		[1, 7],
		[13, 7],
		[14, 7],
		[2, 2],
		[12, 2],
		[2, 12],
		[12, 12],
	];
	for (const [x, y] of rays) pixels.push({ x, y, color: '#ffc93c' });
	return pixels;
})();

/** 三日月のドット絵（13x13）。円から右上へずらした円を抜く。 */
export const MOON_SIZE = 13;
export const MOON_PIXELS: Pixel[] = (() => {
	const pixels: Pixel[] = [];
	const c = 6;
	for (let y = 0; y < MOON_SIZE; y++) {
		for (let x = 0; x < MOON_SIZE; x++) {
			const d = Math.hypot(x - c, y - c);
			const inShadow = Math.hypot(x - 9.2, y - 3.8) <= 5;
			if (d > 6.1 || inShadow) continue;
			pixels.push({ x, y, color: d > 5 ? '#e9d98a' : '#fff7c8' });
		}
	}
	return pixels;
})();

export type Star = { x: number; y: number; size: 1 | 2; bright: boolean };

/** 星の並び。毎回同じ配置になるよう、固定の種から作る（x, y は 0〜1）。 */
export const STARS: Star[] = (() => {
	let seed = 20261208;
	const next = () => {
		seed = (seed * 1103515245 + 12345) % 2 ** 31;
		return seed / 2 ** 31;
	};
	return Array.from({ length: 28 }, () => {
		const bright = next() < 0.25;
		return { x: next(), y: next() * 0.75, size: bright ? 2 : 1, bright } as Star;
	});
})();
