import type { BotSpriteView } from '$lib/api/types';
import {
	MOON_PIXELS,
	MOON_SIZE,
	STARS,
	SUN_PIXELS,
	SUN_SIZE,
	moonPosition,
	skyColors,
	starOpacity,
	sunPosition,
	type Pixel,
	type SkyBody,
} from './sky';
import {
	PARTICLE_SIZE,
	RAIN,
	SNOW,
	particleProgress,
	weatherEffect,
	type WeatherEffect,
} from './weather';

/**
 * UI-18: いまのbotたんの画像。画面のシーン（BotNowStage）と同じ空・天体・ドット絵を
 * Canvas に整数倍で描き、見出しと時刻を白い札に載せる。雨・雪は止めた粒で描く（UI-15）。
 * 色はテーマに追従させない（共有された画像は相手の環境で見られる）。
 */

export const IMAGE_WIDTH = 1200;
export const IMAGE_HEIGHT = 675;
/** ドット絵の倍率。整数倍でないとドットの大きさがそろわない。 */
export const PIXEL_SCALE = 4;
/**
 * 太陽と月が動く範囲（上端からの px）。左下の札（drawCaption）に天体が隠れないよう、
 * 地平は札の上端より上に置く。
 */
const ARC_TOP = 44;
const ARC_BOTTOM = 380;
const MARGIN = 40;
const SKY_BANDS = 8;

const PANEL_BG = 'rgba(255, 255, 255, 0.88)';
const TEXT_STRONG = '#1f2b38';
const TEXT_MUTED = '#4f5f70';
const FONT_STACK =
	'"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", system-ui, sans-serif';
const font = (size: number, weight: 400 | 700 = 400) => `${weight} ${size}px ${FONT_STACK}`;

export type BotNowImageInput = {
	sprite: Pick<BotSpriteView, 'image' | 'width' | 'height' | 'weather'>;
	/** 押した瞬間の日本時間（小数の時）。 */
	hour: number;
	heading: string;
	/** 状態のラベル。知らない status では空文字で、描かない。 */
	status: string;
	/** 押した瞬間の時刻の表記。 */
	time: string;
};

/** 空の中の位置を画像の座標にする。画面と同じく左右に6%ずつ余白を取る。 */
export function placeBody(body: SkyBody): { x: number; y: number } {
	return {
		x: Math.round(IMAGE_WIDTH * (0.06 + body.x * 0.88)),
		y: Math.round(ARC_TOP + body.y * (ARC_BOTTOM - ARC_TOP)),
	};
}

/** ドット絵を下端中央にそろえたときの位置と大きさ。 */
export function spriteRect(sprite: Pick<BotSpriteView, 'width' | 'height'>) {
	const width = sprite.width * PIXEL_SCALE;
	const height = sprite.height * PIXEL_SCALE;
	return { x: Math.round((IMAGE_WIDTH - width) / 2), y: IMAGE_HEIGHT - height, width, height };
}

/** 保存するファイル名。日本時間の押した時刻にする。 */
export function botNowImageFileName(at: Date): string {
	const jst = new Date(at.getTime() + 9 * 60 * 60_000);
	const pad = (n: number) => String(n).padStart(2, '0');
	const date = `${jst.getUTCFullYear()}${pad(jst.getUTCMonth() + 1)}${pad(jst.getUTCDate())}`;
	return `nagi-bot-now-${date}-${pad(jst.getUTCHours())}${pad(jst.getUTCMinutes())}.png`;
}

export async function renderBotNowImage(input: BotNowImageInput): Promise<Blob> {
	const canvas = document.createElement('canvas');
	canvas.width = IMAGE_WIDTH;
	canvas.height = IMAGE_HEIGHT;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('canvas is unavailable');
	ctx.imageSmoothingEnabled = false;

	// Web フォントの読み込み前に描くと measureText がフォールバック幅を返し、札の幅がズレる。
	await document.fonts.ready;

	const effect = weatherEffect(input.sprite.weather);
	drawSky(ctx, input.hour, Boolean(effect));
	if (effect) {
		drawWeather(ctx, effect);
	} else {
		drawStars(ctx, input.hour);
		const moon = moonPosition(input.hour);
		if (moon) drawPixels(ctx, MOON_PIXELS, MOON_SIZE, placeBody(moon));
		const sun = sunPosition(input.hour);
		if (sun) drawPixels(ctx, SUN_PIXELS, SUN_SIZE, placeBody(sun));
	}
	const sprite = await loadImage(input.sprite.image);
	if (!sprite) throw new Error('failed to load the sprite');
	const rect = spriteRect(input.sprite);
	ctx.drawImage(sprite, rect.x, rect.y, rect.width, rect.height);
	drawCaption(ctx, input);
	await drawBrand(ctx);

	return await toBlob(canvas);
}

/** skyGradient と同じく、帯に区切ってから境目をくっきりさせる。 */
function drawSky(ctx: CanvasRenderingContext2D, hour: number, overcast: boolean) {
	const [top, middle, bottom] = skyColors(hour, overcast);
	const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
	for (let i = 0; i < SKY_BANDS; i++) {
		const t = (i + 0.5) / SKY_BANDS;
		const [from, to, local] = t < 0.5 ? [top, middle, t * 2] : [middle, bottom, (t - 0.5) * 2];
		ctx.fillStyle = `rgb(${from.map((v, c) => mix(v, to[c], local)).join(', ')})`;
		const y0 = Math.round((i / SKY_BANDS) * IMAGE_HEIGHT);
		const y1 = Math.round(((i + 1) / SKY_BANDS) * IMAGE_HEIGHT);
		ctx.fillRect(0, y0, IMAGE_WIDTH, y1 - y0);
	}
}

function drawStars(ctx: CanvasRenderingContext2D, hour: number) {
	const opacity = starOpacity(hour);
	if (opacity <= 0) return;
	ctx.save();
	ctx.globalAlpha = opacity;
	for (const star of STARS) {
		ctx.fillStyle = star.bright ? '#ffffff' : '#c9d6ff';
		const size = star.size * PIXEL_SCALE;
		ctx.fillRect(Math.round(star.x * IMAGE_WIDTH), Math.round(star.y * ARC_BOTTOM), size, size);
	}
	ctx.restore();
}

/** 雨粒・雪の止めた位置（左上）。ドットの格子に合わせ、上端の外から下端の外までの途中に置く。 */
export function placeParticles(effect: WeatherEffect): { x: number; y: number }[] {
	const snap = (v: number) => Math.round(v / PIXEL_SCALE) * PIXEL_SCALE;
	const start = -8 * PIXEL_SCALE;
	const fall = IMAGE_HEIGHT - start;
	return (effect === 'rain' ? RAIN : SNOW).map((p) => ({
		x: snap(p.x * IMAGE_WIDTH),
		y: snap(start + fall * particleProgress(p)),
	}));
}

function drawWeather(ctx: CanvasRenderingContext2D, effect: WeatherEffect) {
	const { width, height } = PARTICLE_SIZE[effect];
	ctx.fillStyle = effect === 'rain' ? 'rgba(255, 255, 255, 0.9)' : '#ffffff';
	for (const at of placeParticles(effect)) {
		ctx.fillRect(at.x, at.y, width * PIXEL_SCALE, height * PIXEL_SCALE);
	}
}

function drawPixels(
	ctx: CanvasRenderingContext2D,
	pixels: Pixel[],
	size: number,
	center: { x: number; y: number },
) {
	const left = center.x - Math.floor(size / 2) * PIXEL_SCALE;
	const top = center.y - Math.floor(size / 2) * PIXEL_SCALE;
	for (const p of pixels) {
		ctx.fillStyle = p.color;
		ctx.fillRect(left + p.x * PIXEL_SCALE, top + p.y * PIXEL_SCALE, PIXEL_SCALE, PIXEL_SCALE);
	}
}

/** 左下の札。空の色は時刻で変わるので、どの空の上でも読めるよう白地に載せる。 */
function drawCaption(ctx: CanvasRenderingContext2D, input: BotNowImageInput) {
	const x = MARGIN;
	const padX = 28;
	const padY = 24;
	const rows: { text: string; size: number; weight: 400 | 700; color: string; gap: number }[] = [
		{ text: input.heading, size: 26, weight: 700, color: TEXT_MUTED, gap: 0 },
	];
	if (input.status) {
		rows.push({ text: input.status, size: 52, weight: 700, color: TEXT_STRONG, gap: 10 });
	}
	rows.push({ text: input.time, size: 26, weight: 400, color: TEXT_MUTED, gap: 12 });

	let width = 0;
	let height = 0;
	for (const row of rows) {
		ctx.font = font(row.size, row.weight);
		width = Math.max(width, ctx.measureText(row.text).width);
		height += row.gap + row.size * 1.25;
	}
	const y = IMAGE_HEIGHT - MARGIN - (height + padY * 2);
	roundRect(ctx, x, y, width + padX * 2, height + padY * 2, 24);
	ctx.fillStyle = PANEL_BG;
	ctx.fill();

	ctx.textAlign = 'left';
	ctx.textBaseline = 'top';
	let cursor = y + padY;
	for (const row of rows) {
		cursor += row.gap;
		ctx.font = font(row.size, row.weight);
		ctx.fillStyle = row.color;
		ctx.fillText(row.text, x + padX, cursor + row.size * 0.1);
		cursor += row.size * 1.25;
	}
}

/** 右下の札。Nagi のアイコンと名前。 */
async function drawBrand(ctx: CanvasRenderingContext2D) {
	const icon = await loadImage('/nagi_icon.png');
	const label = 'Nagi';
	const iconSize = 44;
	const padX = 18;
	const height = 64;
	ctx.font = font(30, 700);
	const textWidth = ctx.measureText(label).width;
	const width = padX * 2 + (icon ? iconSize + 12 : 0) + textWidth;
	const x = IMAGE_WIDTH - MARGIN - width;
	const y = IMAGE_HEIGHT - MARGIN - height;
	roundRect(ctx, x, y, width, height, height / 2);
	ctx.fillStyle = PANEL_BG;
	ctx.fill();
	let cursor = x + padX;
	if (icon) {
		ctx.save();
		ctx.imageSmoothingEnabled = true;
		roundRect(ctx, cursor, y + (height - iconSize) / 2, iconSize, iconSize, 10);
		ctx.clip();
		ctx.drawImage(icon, cursor, y + (height - iconSize) / 2, iconSize, iconSize);
		ctx.restore();
		cursor += iconSize + 12;
	}
	ctx.fillStyle = TEXT_STRONG;
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	ctx.fillText(label, cursor, y + height / 2 + 1);
}

/** 絵はデータURL、アイコンは同一オリジンなので、どちらも canvas を汚染しない。 */
function loadImage(src: string): Promise<HTMLImageElement | undefined> {
	return new Promise((resolve) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => resolve(undefined);
		img.src = src;
	});
}

function roundRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.arcTo(x + w, y, x + w, y + h, r);
	ctx.arcTo(x + w, y + h, x, y + h, r);
	ctx.arcTo(x, y + h, x, y, r);
	ctx.arcTo(x, y, x + w, y, r);
	ctx.closePath();
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) resolve(blob);
			else reject(new Error('failed to encode the bot-now image'));
		}, 'image/png');
	});
}
