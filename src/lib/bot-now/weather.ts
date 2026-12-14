/** UI-15 の天気の演出。AppView の sprite.weather（横浜の天気の区分）から雨・雪を降らせる。 */

export type WeatherEffect = 'rain' | 'snow';

/** 降らせる天気。sunny・null・知らない値は何も降らせない。 */
export function weatherEffect(weather: unknown): WeatherEffect | undefined {
	if (weather === 'rainy') return 'rain';
	if (weather === 'snowy') return 'snow';
	return undefined;
}

/** 1粒。x は横位置（0〜1）、duration と delay は秒。delay は負にして、最初から空に散らばった状態で始める。 */
export type Particle = { x: number; duration: number; delay: number; drift: number };

/** 粒の大きさ（1倍のときの px）。ドット絵になじむ四角にする。 */
export const PARTICLE_SIZE: Record<WeatherEffect, { width: number; height: number }> = {
	rain: { width: 1, height: 5 },
	snow: { width: 2, height: 2 },
};

/** 止めて描くときに、落ちる途中のどこにいるか（0〜1）。動きを減らす設定と画像（UI-18）で使う。 */
export function particleProgress(p: Particle): number {
	return -p.delay / p.duration;
}

function particles(seed: number, count: number, minDuration: number, spread: number): Particle[] {
	const next = () => {
		seed = (seed * 1103515245 + 12345) % 2 ** 31;
		return seed / 2 ** 31;
	};
	return Array.from({ length: count }, (_, i) => {
		// 横位置は等間隔の区画の中で揺らし、粒が片寄らないようにする。
		const x = (i + 0.15 + next() * 0.7) / count;
		const duration = minDuration + next() * spread;
		return { x, duration, delay: -next() * duration, drift: next() < 0.5 ? -1 : 1 };
	});
}

export const RAIN: Particle[] = particles(20261214, 32, 0.7, 0.35);
export const SNOW: Particle[] = particles(20261225, 18, 4.5, 2.5);
