import type { OmikujiPaperView } from '$lib/api/types';
import { SITE_ORIGIN } from '$lib/seo/seo';
import { omikujiNumber, toKanjiNumber } from './omikuji';

/**
 * ゲストのおみくじの画像（SEASON-29）。ゲストの紙はサーバーに無く、DID で紙を読む共有画像
 * （og/cards/omikuji-card.tsx）を使えないので、画面と同じ紙を端末の中で縦長に描く。
 * 色はテーマに追従させない（tokens.css の --hatsunagi-* と同じ値）。
 */
export const OMIKUJI_IMAGE_WIDTH = 1080;
const MIN_HEIGHT = 1350;
const MARGIN = 60;
const PAPER_PADDING = 30;
const FRAME_PADDING = 42;
const FOOTER_HEIGHT = 96;
const TITLE_WIDTH = 130;
const LABEL_WIDTH = 92;

const COLOR = {
	sky: '#f3efe6',
	skyDeep: '#e6dccb',
	paper: '#fbf7ee',
	edge: '#e8dfcc',
	ink: '#2a2420',
	muted: '#6b5f55',
	red: '#c0333b',
};
const MINCHO =
	'"Omikuji Mincho", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Noto Serif CJK JP", serif';
const SERIF = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Noto Serif CJK JP", serif';
const SANS =
	'"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", system-ui, sans-serif';

/** 行頭に置かない文字。前の行の末尾へはみ出させる。 */
const NO_LINE_START = /^[、。，．！？!?,.）」』】…ー〜ぁぃぅぇぉっゃゅょァィゥェォッャュョ]$/u;

/** 日本語は1文字ずつ、英数字は単語単位で折り返す。 */
export function wrapOmikujiText(
	text: string,
	maxWidth: number,
	measure: (text: string) => number,
): string[] {
	const lines: string[] = [];
	let line = '';
	for (const token of text.trim().match(/[\p{Script=Latin}\p{N}'’\-.,!?;:]+|\s+|./gsu) ?? []) {
		if (/^\s+$/.test(token)) {
			if (line) line += ' ';
			continue;
		}
		if (line && measure(line + token) > maxWidth && !NO_LINE_START.test(token)) {
			lines.push(line.trimEnd());
			line = token;
		} else line += token;
	}
	if (line) lines.push(line.trimEnd());
	return lines;
}

export const omikujiImageFileName = (year: number) => `nagi-hatsunagi-${year}.png`;

export async function renderOmikujiImage(
	paper: OmikujiPaperView,
	locale: 'ja' | 'en',
	labels: { fortune: string; closing: string; event: string },
): Promise<Blob> {
	const canvas = document.createElement('canvas');
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('canvas is unavailable');
	const ja = locale === 'ja';
	const number = omikujiNumber(paper.title);
	const numberLabel = ja ? `第${toKanjiNumber(number)}番` : `No. ${number}`;

	// 画面に出ていない太さや文字だと、読み込む前の代わりの書体で描いてしまう。
	await document.fonts
		.load(`600 48px "Omikuji Mincho"`, `${paper.title}${numberLabel}御神籤凪`)
		.catch(() => undefined);
	const icon = await loadImage('/nagi_icon.png');

	const measureWith = (font: string) => (text: string) => {
		ctx.font = font;
		return ctx.measureText(text).width;
	};
	const left = MARGIN + PAPER_PADDING + FRAME_PADDING;
	const right = OMIKUJI_IMAGE_WIDTH - left;
	const tableLeft = left + TITLE_WIDTH;
	const lineLeft = tableLeft + LABEL_WIDTH + 26;

	const itemFont = `400 33px ${SERIF}`;
	const itemLineHeight = 54;
	const items = paper.items.map((item) => {
		const comment = ja ? item.commentJa : (item.commentEn ?? item.commentJa);
		const label = ja ? item.labelJa : item.labelEn;
		const lines = wrapOmikujiText(comment ?? '', right - lineLeft - 22, measureWith(itemFont));
		ctx.font = `600 ${ja ? 38 : 28}px ${MINCHO}`;
		const labelHeight = ja ? [...label].length * 48 : ctx.measureText(label).width;
		return { label, lines, height: Math.max(lines.length * itemLineHeight, labelHeight) + 48 };
	});
	const closing = ja ? paper.commentJa : (paper.commentEn ?? paper.commentJa);
	const closingFont = `400 33px ${SERIF}`;
	const closingLineHeight = 58;
	// 朱印の分だけ右を空ける。
	const closingLines = wrapOmikujiText(closing ?? '', right - left - 130, measureWith(closingFont));

	const frameTop = MARGIN + PAPER_PADDING;
	const headBottom = frameTop + FRAME_PADDING + 58;
	const bodyTop = headBottom + 36;
	const itemsHeight = items.reduce((sum, item) => sum + item.height, 0);
	const closingHeight = 36 + 48 + Math.max(closingLines.length * closingLineHeight, 110);
	const fixed = bodyTop + 36 + closingHeight + FRAME_PADDING + PAPER_PADDING + FOOTER_HEIGHT;
	const bodyHeight = Math.max(itemsHeight, MIN_HEIGHT - fixed);
	const height = Math.ceil(fixed + bodyHeight);
	const stretch = items.length ? (bodyHeight - itemsHeight) / items.length : 0;

	// 大きさを変えると描画の状態が初期化されるので、測り終えてから決める。
	canvas.width = OMIKUJI_IMAGE_WIDTH;
	canvas.height = height;

	const sky = ctx.createLinearGradient(0, 0, 0, height);
	sky.addColorStop(0, COLOR.sky);
	sky.addColorStop(1, COLOR.skyDeep);
	ctx.fillStyle = sky;
	ctx.fillRect(0, 0, OMIKUJI_IMAGE_WIDTH, height);

	const paperHeight = height - MARGIN - FOOTER_HEIGHT;
	ctx.save();
	ctx.shadowColor = 'rgba(60, 40, 20, 0.2)';
	ctx.shadowBlur = 36;
	ctx.shadowOffsetY = 14;
	ctx.fillStyle = COLOR.paper;
	ctx.fillRect(MARGIN, MARGIN, OMIKUJI_IMAGE_WIDTH - MARGIN * 2, paperHeight);
	ctx.restore();

	const frameLeft = MARGIN + PAPER_PADDING;
	const frameWidth = OMIKUJI_IMAGE_WIDTH - frameLeft * 2;
	const frameHeight = paperHeight - PAPER_PADDING * 2;
	ctx.strokeStyle = COLOR.red;
	ctx.lineWidth = 3;
	ctx.strokeRect(frameLeft, frameTop, frameWidth, frameHeight);
	ctx.strokeRect(frameLeft + 8, frameTop + 8, frameWidth - 16, frameHeight - 16);

	ctx.textBaseline = 'alphabetic';
	ctx.fillStyle = COLOR.red;
	ctx.textAlign = 'left';
	ctx.font = `600 32px ${MINCHO}`;
	ctx.fillText(numberLabel, left, headBottom - 22);
	ctx.textAlign = 'right';
	ctx.font = `600 44px ${MINCHO}`;
	ctx.fillText(ja ? [...labels.fortune].join('\u2009') : labels.fortune, right, headBottom - 20);
	line(ctx, left, headBottom, right, headBottom, 2, COLOR.red);

	drawVerticalTitle(ctx, paper.title, left + (TITLE_WIDTH - 30) / 2, bodyTop, bodyHeight);

	ctx.strokeStyle = COLOR.red;
	ctx.lineWidth = 2;
	ctx.strokeRect(tableLeft, bodyTop, right - tableLeft, bodyHeight);
	line(ctx, tableLeft + LABEL_WIDTH, bodyTop, tableLeft + LABEL_WIDTH, bodyTop + bodyHeight, 2);
	let top = bodyTop;
	items.forEach((item, index) => {
		const rowHeight = item.height + stretch;
		if (index) line(ctx, tableLeft, top, right, top, 2);
		const middle = top + rowHeight / 2;
		drawLabel(ctx, item.label, tableLeft + LABEL_WIDTH / 2, middle, ja);
		drawLines(ctx, item.lines, lineLeft, middle, itemFont, itemLineHeight);
		top += rowHeight;
	});

	const closingTop = bodyTop + bodyHeight + 36;
	line(ctx, left, closingTop, right, closingTop, 2, COLOR.edge);
	ctx.textBaseline = 'alphabetic';
	ctx.textAlign = 'left';
	ctx.fillStyle = COLOR.muted;
	ctx.font = `600 28px ${MINCHO}`;
	ctx.fillText(labels.closing, left, closingTop + 50);
	ctx.fillStyle = COLOR.ink;
	ctx.font = closingFont;
	closingLines.forEach((text, index) =>
		ctx.fillText(text, left, closingTop + 50 + 54 + index * closingLineHeight),
	);
	drawSeal(ctx, right - 48, frameTop + frameHeight - FRAME_PADDING - 40);

	drawFooter(ctx, `${labels.event} ${paper.year}`, icon, height - FOOTER_HEIGHT / 2);
	return await toBlob(canvas);
}

function line(
	ctx: CanvasRenderingContext2D,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	width: number,
	color = COLOR.red,
) {
	ctx.strokeStyle = color;
	ctx.lineWidth = width;
	ctx.beginPath();
	ctx.moveTo(x1, y1);
	ctx.lineTo(x2, y2);
	ctx.stroke();
}

/** Canvas は縦書きを持たないので1文字ずつ積む。横棒の類は回し、小書きの仮名は右上へ寄せる。 */
function drawVerticalTitle(
	ctx: CanvasRenderingContext2D,
	title: string,
	x: number,
	top: number,
	height: number,
) {
	const chars = [...title];
	const size = Math.min(76, height / (chars.length * 1.12));
	ctx.font = `600 ${size}px ${MINCHO}`;
	ctx.fillStyle = COLOR.ink;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	chars.forEach((char, index) => {
		const y = top + (index + 0.5) * size * 1.12;
		const small = /[ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/u.test(char) ? size * 0.1 : 0;
		ctx.save();
		ctx.translate(x + small, y - small);
		if (/[ー－\-—〜～…]/u.test(char)) ctx.rotate(Math.PI / 2);
		ctx.fillText(char, 0, 0);
		ctx.restore();
	});
}

function drawLabel(
	ctx: CanvasRenderingContext2D,
	label: string,
	x: number,
	y: number,
	vertical: boolean,
) {
	ctx.fillStyle = COLOR.red;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	if (vertical) {
		ctx.font = `600 38px ${MINCHO}`;
		const chars = [...label];
		chars.forEach((char, index) =>
			ctx.fillText(char, x, y + (index - (chars.length - 1) / 2) * 48),
		);
		return;
	}
	// 英語の見出しは画面の縦書きと同じく、横倒しにする。
	ctx.font = `600 28px ${MINCHO}`;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(Math.PI / 2);
	ctx.fillText(label, 0, 0);
	ctx.restore();
}

function drawLines(
	ctx: CanvasRenderingContext2D,
	lines: string[],
	x: number,
	middle: number,
	font: string,
	lineHeight: number,
) {
	ctx.font = font;
	ctx.fillStyle = COLOR.ink;
	ctx.textAlign = 'left';
	ctx.textBaseline = 'middle';
	lines.forEach((text, index) =>
		ctx.fillText(text, x, middle + (index - (lines.length - 1) / 2) * lineHeight),
	);
}

function drawSeal(ctx: CanvasRenderingContext2D, x: number, y: number) {
	ctx.save();
	ctx.globalAlpha = 0.85;
	ctx.translate(x, y);
	ctx.rotate((-6 * Math.PI) / 180);
	ctx.strokeStyle = COLOR.red;
	ctx.lineWidth = 5;
	ctx.strokeRect(-46, -46, 92, 92);
	ctx.fillStyle = COLOR.red;
	ctx.font = `600 56px ${MINCHO}`;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillText('凪', 0, 3);
	ctx.restore();
}

/** 画像だけが渡っても初凪へ来られるよう、催しの名前とページの場所を添える。 */
function drawFooter(
	ctx: CanvasRenderingContext2D,
	label: string,
	icon: HTMLImageElement | undefined,
	middle: number,
) {
	ctx.textBaseline = 'middle';
	ctx.textAlign = 'left';
	ctx.fillStyle = COLOR.ink;
	ctx.font = `700 30px ${SANS}`;
	let x = MARGIN;
	if (icon) {
		ctx.drawImage(icon, x, middle - 22, 44, 44);
		x += 58;
	}
	ctx.fillText(`Nagi  ${label}`, x, middle);
	ctx.textAlign = 'right';
	ctx.fillStyle = COLOR.muted;
	ctx.font = `400 26px ${SANS}`;
	ctx.fillText(`${new URL(SITE_ORIGIN).host}/hatsunagi`, OMIKUJI_IMAGE_WIDTH - MARGIN, middle);
}

function loadImage(src: string): Promise<HTMLImageElement | undefined> {
	return new Promise((resolve) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => resolve(undefined);
		image.src = src;
	});
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) resolve(blob);
			else reject(new Error('failed to encode the omikuji image'));
		}, 'image/png');
	});
}
