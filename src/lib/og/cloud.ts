/**
 * ワードクラウドの配置（ふりかえりの画面と共有画像で共有する）。
 *
 * 大きいものから順に、中央から渦巻き（アルキメデス螺旋）に沿って重ならない場所へ置く。
 * 文字の幅は実測せず文字の種類から見積もるので、ブラウザでも satori でも同じ配置になる。
 * 乱数を使わないので、本人とシェアした人が同じ形を見る。
 */

export type CloudItem = { width: number; height: number };
export type Placed = { x: number; y: number; width: number; height: number };
export type CloudLayout = { placed: Placed[]; width: number; height: number };

/** 1文字の幅を em で見積もる（CJK とかな・全角は1、ほかは0.6）。 */
export function estimateTextWidth(text: string, fontSize: number): number {
	let em = 0;
	for (const char of text) {
		em += /[　-鿿가-힯＀-￯]/u.test(char) ? 1 : 0.6;
	}
	return em * fontSize;
}

const overlaps = (a: Placed, b: Placed, gap: number) =>
	a.x < b.x + b.width + gap &&
	b.x < a.x + a.width + gap &&
	a.y < b.y + b.height + gap &&
	b.y < a.y + a.height + gap;

/**
 * 並べる。items は大きさの順でなくてよい（大きいものから置く）。
 * 返す座標は全体の左上を原点にした値で、width / height は全体の大きさ。
 * aspect は横長にしたい比（幅 / 高さ）。
 */
export function layoutCloud(
	items: CloudItem[],
	options: { gap?: number; aspect?: number } = {},
): CloudLayout {
	const gap = options.gap ?? 4;
	const aspect = options.aspect ?? 1.6;
	const order = items
		.map((item, index) => ({ item, index }))
		.sort(
			(a, b) => b.item.width * b.item.height - a.item.width * a.item.height || a.index - b.index,
		);
	const placed: Array<Placed | undefined> = new Array(items.length);
	const done: Placed[] = [];
	for (const { item, index } of order) {
		let spot: Placed | undefined;
		for (let t = 0; t < 20000 && !spot; t += 1) {
			const angle = t * 0.1;
			const radius = 0.7 * angle;
			const candidate = {
				x: Math.cos(angle) * radius * aspect - item.width / 2,
				y: Math.sin(angle) * radius - item.height / 2,
				width: item.width,
				height: item.height,
			};
			if (!done.some((other) => overlaps(candidate, other, gap))) spot = candidate;
		}
		const final = spot ?? { x: 0, y: 0, width: item.width, height: item.height };
		done.push(final);
		placed[index] = final;
	}
	const minX = Math.min(0, ...done.map((p) => p.x));
	const minY = Math.min(0, ...done.map((p) => p.y));
	const maxX = Math.max(0, ...done.map((p) => p.x + p.width));
	const maxY = Math.max(0, ...done.map((p) => p.y + p.height));
	return {
		placed: placed.map((p) => ({ ...p!, x: p!.x - minX, y: p!.y - minY })),
		width: maxX - minX,
		height: maxY - minY,
	};
}

/** 大きさの段階（1〜5）ごとの文字の大きさ（px、配置の基準）。 */
export const CLOUD_WORD_PX = [0, 15, 19, 25, 34, 48];
/** 大きさの段階（1〜5）ごとの絵文字の大きさ（px、配置の基準）。 */
export const CLOUD_EMOJI_PX = [0, 40, 52, 66, 84, 112];

/** 大きさの段階（1〜5）ごとのアバターの直径（px、配置の基準）。 */
export const CLOUD_AVATAR_PX = [0, 36, 48, 62, 80, 104];

/** 言葉のワードクラウドの配置。 */
export function layoutWords(words: Array<{ term: string; weight: number }>, aspect = 1.6) {
	return layoutCloud(
		words.map(({ term, weight }) => {
			const size = CLOUD_WORD_PX[weight] ?? CLOUD_WORD_PX[1];
			return { width: estimateTextWidth(term, size) + size * 0.2, height: size * 1.2 };
		}),
		{ gap: 3, aspect },
	);
}

/** 絵文字のクラウドの配置。 */
export function layoutEmojis(emojis: Array<{ weight: number }>, aspect = 1.3) {
	return layoutCloud(
		emojis.map(({ weight }) => {
			const size = CLOUD_EMOJI_PX[weight] ?? CLOUD_EMOJI_PX[1];
			return { width: size, height: size };
		}),
		{ gap: 4, aspect },
	);
}

/** よく関わった人のアバターの配置。 */
export function layoutAvatars(people: Array<{ weight: number }>, aspect = 1.4) {
	return layoutCloud(
		people.map(({ weight }) => {
			const size = CLOUD_AVATAR_PX[weight] ?? CLOUD_AVATAR_PX[1];
			return { width: size, height: size };
		}),
		{ gap: 6, aspect },
	);
}
