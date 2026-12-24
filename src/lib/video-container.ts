/**
 * MP4・MOV（ISO BMFF / QuickTime）のボックスを直接読み、長さと縦横を取る。
 * `<video>` がメタデータを返さないときの代わりに使う（MEDIA-08、issue #519）。
 * ファイル全体は読まない。最上位のボックスの見出しと moov だけを読む。
 */

import type { VideoMetadata } from './video';

export type ContainerVerdict =
	{ ok: true; metadata: VideoMetadata } | { ok: false; reason: 'no-picture' | 'no-duration' };

/** moov がこれより大きいファイルは読まない（10分の60fpsでも数MB）。 */
const MAX_MOOV_BYTES = 64 * 1024 * 1024;
const MAX_TOP_LEVEL_BOXES = 256;
const MAX_DIMENSION = 16_384;
const TOP_LEVEL_TYPES = new Set([
	'ftyp',
	'moov',
	'mdat',
	'free',
	'skip',
	'wide',
	'pnot',
	'uuid',
	'pdin',
	'meta',
	'styp',
	'sidx',
	'moof',
	'mfra',
]);

type Box = { type: string; end: number; body: number };

class Unparseable extends Error {}

const fail = (message: string): never => {
	throw new Unparseable(message);
};

/** 4文字の型が印字可能な ASCII か。壊れたデータを型として読まないため。 */
function isBoxType(type: string) {
	return /^[\x20-\x7e]{4}$/.test(type);
}

function typeAt(view: DataView, offset: number) {
	return String.fromCharCode(
		view.getUint8(offset),
		view.getUint8(offset + 1),
		view.getUint8(offset + 2),
		view.getUint8(offset + 3),
	);
}

function uint64(view: DataView, offset: number) {
	const value = view.getUint32(offset) * 2 ** 32 + view.getUint32(offset + 4);
	if (!Number.isSafeInteger(value)) fail('64-bit value out of range');
	return value;
}

/** view の offset から始まるボックスの見出しを読む。limit はそのボックスを含む親の終わり。 */
function boxAt(view: DataView, offset: number, limit: number): Box {
	if (offset + 8 > limit) fail('truncated box header');
	let size = view.getUint32(offset);
	const type = typeAt(view, offset + 4);
	if (!isBoxType(type)) fail('invalid box type');
	let header = 8;
	if (size === 1) {
		if (offset + 16 > limit) fail('truncated large size');
		size = uint64(view, offset + 8);
		header = 16;
	} else if (size === 0) size = limit - offset;
	if (type === 'uuid') header += 16;
	if (size < header || offset + size > limit) fail('box size out of range');
	return { type, end: offset + size, body: offset + header };
}

function children(view: DataView, start: number, end: number) {
	const boxes: Box[] = [];
	for (let offset = start; offset < end;) {
		// QuickTime の古い書き出しは、親の末尾に4バイトの0を置くことがある。
		if (end - offset < 8) break;
		const box = boxAt(view, offset, end);
		boxes.push(box);
		offset = box.end;
	}
	return boxes;
}

const child = (view: DataView, parent: Box, type: string) =>
	children(view, parent.body, parent.end).find((box) => box.type === type);

async function read(file: Blob, start: number, end: number) {
	return new DataView(await file.slice(start, end).arrayBuffer());
}

/** 最上位のボックスの見出し。中身は読まないので、大きさはファイルの大きさと比べる。 */
async function topLevelBoxAt(file: Blob, offset: number) {
	const head = await read(file, offset, Math.min(offset + 16, file.size));
	if (head.byteLength < 8) fail('truncated box header');
	let size = head.getUint32(0);
	const type = typeAt(head, 4);
	if (!isBoxType(type)) fail('invalid box type');
	let header = 8;
	if (size === 1) {
		if (head.byteLength < 16) fail('truncated large size');
		size = uint64(head, 8);
		header = 16;
	} else if (size === 0) size = file.size - offset;
	if (size < header || offset + size > file.size) fail('box size out of range');
	return { type, end: offset + size };
}

/** 最上位のボックスをたどって moov を探す。mdat の中身は読まない。 */
async function findMoov(file: Blob) {
	for (let offset = 0, count = 0; offset < file.size; count++) {
		if (count >= MAX_TOP_LEVEL_BOXES) fail('too many top-level boxes');
		const box = await topLevelBoxAt(file, offset);
		if (count === 0 && !TOP_LEVEL_TYPES.has(box.type)) fail('not an ISO BMFF file');
		if (box.type === 'moov') {
			if (box.end - offset > MAX_MOOV_BYTES) fail('moov too large');
			return read(file, offset, box.end);
		}
		offset = box.end;
	}
	return fail('no moov');
}

/** フルボックスの version。1 なら時刻と長さが64ビット。 */
function fullBoxVersion(view: DataView, box: Box) {
	if (box.body + 4 > box.end) fail('truncated full box');
	return view.getUint8(box.body);
}

function movieHeader(view: DataView, mvhd: Box) {
	const version = fullBoxVersion(view, mvhd);
	const at = mvhd.body + 4;
	const need = version === 1 ? 28 : 16;
	if (at + need > mvhd.end) fail('truncated mvhd');
	if (version === 1) return { timescale: view.getUint32(at + 16), duration: uint64(view, at + 20) };
	const duration = view.getUint32(at + 12);
	return { timescale: view.getUint32(at + 8), duration: duration === 0xffffffff ? 0 : duration };
}

function trackHeader(view: DataView, tkhd: Box) {
	const version = fullBoxVersion(view, tkhd);
	const flags = view.getUint32(tkhd.body) & 0xffffff;
	let at = tkhd.body + 4;
	const timesBytes = version === 1 ? 32 : 20;
	if (at + timesBytes + 52 + 8 > tkhd.end) fail('truncated tkhd');
	const duration =
		version === 1
			? uint64(view, at + 24)
			: view.getUint32(at + 16) === 0xffffffff
				? 0
				: view.getUint32(at + 16);
	at += timesBytes + 16; // reserved(8) layer(2) alternate_group(2) volume(2) reserved(2)
	const matrix = Array.from({ length: 9 }, (_, i) => view.getInt32(at + i * 4));
	at += 36;
	return {
		enabled: (flags & 1) === 1,
		duration,
		matrix,
		width: view.getUint32(at) / 65_536,
		height: view.getUint32(at + 4) / 65_536,
	};
}

function handlerType(view: DataView, hdlr: Box) {
	// version/flags(4) pre_defined または QuickTime の component type(4) の次。
	if (hdlr.body + 12 > hdlr.end) fail('truncated hdlr');
	return typeAt(view, hdlr.body + 8);
}

/** stsd の最初の映像サンプルの縦横。tkhd が 0 のときだけ使う。 */
function sampleEntrySize(view: DataView, stsd: Box) {
	const entries = stsd.body + 8;
	if (entries + 36 > stsd.end) return undefined;
	const entry = boxAt(view, entries, stsd.end);
	if (entry.body + 28 > entry.end) return undefined;
	return { width: view.getUint16(entry.body + 24), height: view.getUint16(entry.body + 26) };
}

/** 回転行列が90度か270度なら、表示上の縦横を入れ替える。 */
function isQuarterTurn(matrix: number[]) {
	const [a, b, , c, d] = matrix;
	return a === 0 && d === 0 && b !== 0 && c !== 0;
}

function parseMoov(view: DataView): ContainerVerdict {
	const moov = boxAt(view, 0, view.byteLength);
	const top = children(view, moov.body, moov.end);
	const mvhd = top.find((box) => box.type === 'mvhd') ?? fail('no mvhd');
	const movie = movieHeader(view, mvhd);

	let longest = movie.duration;
	const mvex = top.find((box) => box.type === 'mvex');
	const mehd = mvex && child(view, mvex, 'mehd');
	if (mehd) {
		const version = fullBoxVersion(view, mehd);
		if (mehd.body + (version === 1 ? 12 : 8) > mehd.end) fail('truncated mehd');
		longest = Math.max(
			longest,
			version === 1 ? uint64(view, mehd.body + 4) : view.getUint32(mehd.body + 4),
		);
	}

	const videos: { enabled: boolean; width: number; height: number }[] = [];
	for (const trak of top.filter((box) => box.type === 'trak')) {
		const tkhdBox = child(view, trak, 'tkhd');
		const mdia = child(view, trak, 'mdia');
		if (!tkhdBox || !mdia) continue;
		const tkhd = trackHeader(view, tkhdBox);
		// 映像以外のトラックも、偽の短い mvhd で長さの確認をすり抜けさせないよう比べる。
		longest = Math.max(longest, tkhd.duration);
		const hdlr = child(view, mdia, 'hdlr');
		if (!hdlr || handlerType(view, hdlr) !== 'vide') continue;
		let { width, height } = tkhd;
		if (!width || !height) {
			const minf = child(view, mdia, 'minf');
			const stbl = minf && child(view, minf, 'stbl');
			const stsd = stbl && child(view, stbl, 'stsd');
			const size = stsd && sampleEntrySize(view, stsd);
			if (size) ({ width, height } = size);
		}
		if (isQuarterTurn(tkhd.matrix)) [width, height] = [height, width];
		videos.push({ enabled: tkhd.enabled, width: Math.round(width), height: Math.round(height) });
	}

	const video = videos.find((track) => track.enabled) ?? videos[0];
	if (!video || !video.width || !video.height) return { ok: false, reason: 'no-picture' };
	if (video.width > MAX_DIMENSION || video.height > MAX_DIMENSION) fail('dimension out of range');
	if (!movie.timescale || !longest) {
		// fragmented MP4 は mvhd が 0 でも中身はある。長さを確かめられないので判断しない。
		if (mvex) fail('fragmented without total duration');
		return { ok: false, reason: 'no-duration' };
	}
	return {
		ok: true,
		metadata: {
			duration: longest / movie.timescale,
			aspectRatio: { width: video.width, height: video.height },
		},
	};
}

/**
 * MP4・MOV の moov から長さと縦横を読む。判断できない（ボックス形式でない、壊れている、
 * 読み出せない）ときは undefined を返す。映像が無い・長さが無いと分かったときは、その理由を返す。
 */
export async function readContainerMetadata(file: Blob): Promise<ContainerVerdict | undefined> {
	try {
		return parseMoov(await findMoov(file));
	} catch {
		// 壊れたボックス（Unparseable・RangeError）も、File の読み出し自体の失敗
		// （NotReadableError など）も、判断できないとして扱う。
		return undefined;
	}
}
