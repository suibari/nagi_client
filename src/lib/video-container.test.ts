import { describe, expect, it } from 'vitest';
import { readContainerMetadata } from './video-container';
import {
	ascii,
	box,
	concat,
	file,
	ftyp,
	fullBox,
	mdat,
	mvhd,
	ROTATE_90,
	screenRecordingMoov,
	tkhd,
	trak,
	u32,
	u64,
	zeros,
} from './video-container.fixtures';

describe('readContainerMetadata（#519）', () => {
	it('moov が末尾にあっても、mdat を読まずに長さと縦横を取る', async () => {
		const blob = file(ftyp, mdat(4096), screenRecordingMoov());
		await expect(readContainerMetadata(blob)).resolves.toEqual({
			ok: true,
			metadata: { duration: 8.5, aspectRatio: { width: 886, height: 1920 } },
		});
	});

	it('moov が先頭にあっても読む', async () => {
		await expect(
			readContainerMetadata(file(ftyp, screenRecordingMoov(), mdat(64))),
		).resolves.toMatchObject({ ok: true, metadata: { duration: 8.5 } });
	});

	it('64ビットの大きさを持つ mdat と version 1 の mvhd を読む', async () => {
		const largeMdat = concat(u32(1), ascii('mdat'), u64(16 + 32), zeros(32));
		const moov = box(
			'moov',
			mvhd(90_000, 90_000 * 12, 1),
			trak('vide', tkhd({ duration: 0, width: 1920, height: 1080 })),
		);
		await expect(readContainerMetadata(file(ftyp, largeMdat, moov))).resolves.toEqual({
			ok: true,
			metadata: { duration: 12, aspectRatio: { width: 1920, height: 1080 } },
		});
	});

	it('回転行列が90度なら、表示上の縦横に入れ替える', async () => {
		const moov = box(
			'moov',
			mvhd(600, 600 * 5),
			trak('vide', tkhd({ duration: 600 * 5, width: 1920, height: 1080, matrix: ROTATE_90 })),
		);
		await expect(readContainerMetadata(file(ftyp, mdat(8), moov))).resolves.toMatchObject({
			ok: true,
			metadata: { aspectRatio: { width: 1080, height: 1920 } },
		});
	});

	it('長さはそのまま返し、10分の上限は呼び出し側で確かめる', async () => {
		await expect(
			readContainerMetadata(file(ftyp, mdat(8), screenRecordingMoov(601))),
		).resolves.toMatchObject({ ok: true, metadata: { duration: 601 } });
	});

	it('mvhd が短くても、トラックの方が長ければ長い方を使う', async () => {
		const moov = box(
			'moov',
			mvhd(600, 600 * 5),
			trak('vide', tkhd({ duration: 600 * 700, width: 886, height: 1920 })),
		);
		await expect(readContainerMetadata(file(ftyp, moov))).resolves.toMatchObject({
			ok: true,
			metadata: { duration: 700 },
		});
	});

	it('映像トラックが無ければ「映像が無い」と判断する', async () => {
		const moov = box(
			'moov',
			mvhd(600, 600 * 5),
			trak('soun', tkhd({ duration: 600 * 5, width: 0, height: 0 })),
		);
		await expect(readContainerMetadata(file(ftyp, moov))).resolves.toEqual({
			ok: false,
			reason: 'no-picture',
		});
	});

	it('映像の縦横が0なら「映像が無い」と判断する', async () => {
		const moov = box(
			'moov',
			mvhd(600, 600 * 5),
			trak('vide', tkhd({ duration: 600 * 5, width: 0, height: 0 })),
		);
		await expect(readContainerMetadata(file(ftyp, moov))).resolves.toEqual({
			ok: false,
			reason: 'no-picture',
		});
	});

	it('長さが0か timescale が0なら「長さが無い」と判断する', async () => {
		for (const [timescale, duration] of [
			[600, 0],
			[0, 600],
		]) {
			const moov = box(
				'moov',
				mvhd(timescale, duration),
				trak('vide', tkhd({ duration: 0, width: 886, height: 1920 })),
			);
			await expect(readContainerMetadata(file(ftyp, moov))).resolves.toEqual({
				ok: false,
				reason: 'no-duration',
			});
		}
	});

	it('長さの無い fragmented MP4 は判断しない', async () => {
		const moov = box(
			'moov',
			mvhd(1000, 0),
			trak('vide', tkhd({ duration: 0, width: 886, height: 1920 })),
			box('mvex', box('trex', zeros(24))),
		);
		await expect(
			readContainerMetadata(file(ftyp, moov, box('moof', zeros(8)))),
		).resolves.toBeUndefined();
	});

	it('fragmented MP4 でも mehd に長さがあれば使う', async () => {
		const moov = box(
			'moov',
			mvhd(1000, 0),
			trak('vide', tkhd({ duration: 0, width: 886, height: 1920 })),
			box('mvex', fullBox('mehd', 0, 0, u32(9_000))),
		);
		await expect(readContainerMetadata(file(ftyp, moov))).resolves.toMatchObject({
			ok: true,
			metadata: { duration: 9 },
		});
	});

	it('壊れたボックスや、ボックス形式でないファイルは判断しない', async () => {
		const truncatedMoov = screenRecordingMoov().slice(0, 60);
		const oversizedMdat = concat(u32(1_000_000), ascii('mdat'), zeros(16));
		const cases = [
			new Blob([ascii('not a movie')]),
			// WebM（EBML）はボックス形式でない。
			new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])]),
			file(ftyp, truncatedMoov),
			file(ftyp, oversizedMdat, screenRecordingMoov()),
			file(ftyp, mdat(32)),
			file(concat(u32(4), ascii('ftyp'))),
			new Blob([]),
		];
		for (const blob of cases) await expect(readContainerMetadata(blob)).resolves.toBeUndefined();
	});

	it('ファイルを読み出せなければ判断しない', async () => {
		const unreadable = {
			size: 100,
			slice: () => ({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) }),
		} as unknown as Blob;
		await expect(readContainerMetadata(unreadable)).resolves.toBeUndefined();
	});
});
