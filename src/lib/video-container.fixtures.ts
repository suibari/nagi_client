/** テスト用に、MP4・MOV のボックスを組み立てる（#519）。 */

export const u32 = (value: number) => {
	const bytes = new Uint8Array(4);
	new DataView(bytes.buffer).setUint32(0, value);
	return bytes;
};
export const u64 = (value: number) => {
	const bytes = new Uint8Array(8);
	const view = new DataView(bytes.buffer);
	view.setUint32(0, Math.floor(value / 2 ** 32));
	view.setUint32(4, value >>> 0);
	return bytes;
};
export const i32 = (value: number) => {
	const bytes = new Uint8Array(4);
	new DataView(bytes.buffer).setInt32(0, value);
	return bytes;
};
export const ascii = (text: string) => new TextEncoder().encode(text);
export const zeros = (length: number) => new Uint8Array(length);
export const concat = (...parts: Uint8Array[]) => {
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}
	return out;
};
export const box = (type: string, ...payload: Uint8Array[]) => {
	const body = concat(...payload);
	return concat(u32(body.length + 8), ascii(type), body);
};
export const fullBox = (type: string, version: number, flags: number, ...payload: Uint8Array[]) =>
	box(type, u32((version << 24) | flags), ...payload);

export const IDENTITY = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
/** iPhone の縦向き撮影と同じ、90度回転の行列。 */
export const ROTATE_90 = [0, 0x10000, 0, -0x10000, 0, 0, 0, 0, 0x40000000];

export const mvhd = (timescale: number, duration: number, version = 0) =>
	version === 1
		? fullBox('mvhd', 1, 0, u64(0), u64(0), u32(timescale), u64(duration), zeros(80))
		: fullBox('mvhd', 0, 0, u32(0), u32(0), u32(timescale), u32(duration), zeros(80));

export const tkhd = (options: {
	duration: number;
	width: number;
	height: number;
	matrix?: number[];
	flags?: number;
}) =>
	fullBox(
		'tkhd',
		0,
		options.flags ?? 3,
		u32(0),
		u32(0),
		u32(1),
		u32(0),
		u32(options.duration),
		zeros(16),
		...(options.matrix ?? IDENTITY).map(i32),
		u32(options.width * 65_536),
		u32(options.height * 65_536),
	);

export const hdlr = (handler: string) =>
	fullBox('hdlr', 0, 0, ascii('mhlr'), ascii(handler), zeros(12), ascii('\0'));

export const trak = (handler: string, header: Uint8Array) =>
	box('trak', header, box('mdia', fullBox('mdhd', 0, 0, zeros(20)), hdlr(handler)));

export const ftyp = box('ftyp', ascii('qt  '), u32(0), ascii('qt  '));
export const mdat = (length: number) => box('mdat', zeros(length));

/** iPhone の画面収録に近い縦長の MOV（886×1920、timescale 600）。 */
export const screenRecordingMoov = (seconds = 8.5, extra: Uint8Array[] = []) =>
	box(
		'moov',
		mvhd(600, seconds * 600),
		trak('vide', tkhd({ duration: seconds * 600, width: 886, height: 1920 })),
		trak('soun', tkhd({ duration: seconds * 600, width: 0, height: 0 })),
		...extra,
	);

export const file = (...parts: Uint8Array[]) =>
	new Blob([concat(...parts)], { type: 'video/quicktime' });
