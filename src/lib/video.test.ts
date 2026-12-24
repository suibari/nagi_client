import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeFailure } from '$lib/errors/failure-message';
import {
	blobExistsOnPds,
	blueskyVideoUrls,
	checkVideoFile,
	checkVideoMetadata,
	isMissingScopeError,
	jobStatusOf,
	phaseOfJobState,
	readVideoMetadata,
	uploadVideo,
	VideoMetadataError,
	VideoUploadError,
	waitForVideoJob,
	type MetadataVideo,
} from './video';
import type { ContainerVerdict } from './video-container';
import { file as movFile, ftyp, mdat, screenRecordingMoov } from './video-container.fixtures';

const codeOf = (run: () => unknown) => {
	try {
		run();
	} catch (error) {
		return error instanceof VideoUploadError ? error.code : 'unexpected';
	}
	return undefined;
};

describe('checkVideoFile / checkVideoMetadata', () => {
	it('accepts videos Bluesky can process and rejects the rest before uploading', () => {
		expect(codeOf(() => checkVideoFile({ type: 'video/mp4', size: 10 }))).toBeUndefined();
		expect(codeOf(() => checkVideoFile({ type: 'video/quicktime', size: 10 }))).toBeUndefined();
		expect(codeOf(() => checkVideoFile({ type: 'image/gif', size: 10 }))).toBe('type');
		expect(codeOf(() => checkVideoFile({ type: 'video/mp4', size: 100_000_001 }))).toBeUndefined();
		expect(codeOf(() => checkVideoFile({ type: 'video/mp4', size: 300_000_000 }))).toBeUndefined();
		expect(codeOf(() => checkVideoFile({ type: 'video/mp4', size: 300_000_001 }))).toBe('size');
	});

	it('limits videos to ten minutes', () => {
		const aspectRatio = { width: 16, height: 9 };
		expect(codeOf(() => checkVideoMetadata({ duration: 180, aspectRatio }))).toBeUndefined();
		expect(codeOf(() => checkVideoMetadata({ duration: 180.5, aspectRatio }))).toBeUndefined();
		expect(codeOf(() => checkVideoMetadata({ duration: 600, aspectRatio }))).toBeUndefined();
		expect(codeOf(() => checkVideoMetadata({ duration: 600.5, aspectRatio }))).toBe('duration');
		expect(codeOf(() => checkVideoMetadata({ duration: Number.NaN, aspectRatio }))).toBe(
			'metadata',
		);
	});

	it('長さが取れない動画は、理由を「長さ」として落とす（#519）', () => {
		const aspectRatio = { width: 886, height: 1920 };
		for (const duration of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
			let thrown: unknown;
			try {
				checkVideoMetadata({ duration, aspectRatio });
			} catch (error) {
				thrown = error;
			}
			expect(thrown).toBeInstanceOf(VideoMetadataError);
			expect((thrown as VideoMetadataError).reason).toBe('no-duration');
		}
	});
});

describe('readVideoMetadata（#519）', () => {
	const fakeVideo = (props: Partial<Record<'duration' | 'videoWidth' | 'videoHeight', number>>) => {
		const video = {
			duration: Number.NaN,
			videoWidth: 0,
			videoHeight: 0,
			error: null as { code: number; message: string } | null,
			preload: '',
			muted: false,
			playsInline: false,
			src: '',
			onloadedmetadata: null as (() => void) | null,
			ondurationchange: null as (() => void) | null,
			onloadeddata: null as (() => void) | null,
			oncanplay: null as (() => void) | null,
			onresize: null as (() => void) | null,
			onerror: null as (() => void) | null,
			removeAttribute: vi.fn(),
			load: vi.fn(),
			...props,
		};
		return video;
	};
	const read = (
		video: ReturnType<typeof fakeVideo>,
		timeoutMs = 1_000,
		readContainer: () => Promise<ContainerVerdict | undefined> = async () => undefined,
	) =>
		readVideoMetadata(new Blob(['x'], { type: 'video/quicktime' }), {
			createVideo: () => video as unknown as MetadataVideo,
			readContainer,
			timeoutMs,
		});
	const parsed: ContainerVerdict = {
		ok: true,
		metadata: { duration: 8.5, aspectRatio: { width: 886, height: 1920 } },
	};
	const reasonOf = async (promise: Promise<unknown>) => {
		try {
			await promise;
		} catch (error) {
			return error instanceof VideoMetadataError
				? { code: error.code, reason: error.reason, mediaErrorCode: error.mediaErrorCode }
				: 'unexpected';
		}
		return undefined;
	};

	afterEach(() => vi.useRealTimers());

	it('長さと縦横が取れれば返し、要素を片付ける', async () => {
		const video = fakeVideo({ duration: 8.084, videoWidth: 886, videoHeight: 1920 });
		const promise = read(video);
		video.onloadedmetadata?.();
		await expect(promise).resolves.toEqual({
			duration: 8.084,
			aspectRatio: { width: 886, height: 1920 },
		});
		expect(video.preload).toBe('metadata');
		expect(video.playsInline).toBe(true);
		expect(video.removeAttribute).toHaveBeenCalledWith('src');
		expect(video.load).toHaveBeenCalled();
	});

	it('デコードできないときは MediaError のコードを持って落とす', async () => {
		const video = fakeVideo({});
		const promise = read(video);
		video.error = { code: 4, message: 'unsupported' };
		video.onerror?.();
		expect(await reasonOf(promise)).toEqual({
			code: 'metadata',
			reason: 'decode',
			mediaErrorCode: 4,
		});
	});

	it('縦横が0なら「映像が無い」として落とす', async () => {
		const video = fakeVideo({ duration: 8, videoWidth: 0, videoHeight: 0 });
		const promise = read(video);
		video.onloadedmetadata?.();
		expect(await reasonOf(promise)).toMatchObject({ code: 'metadata', reason: 'no-picture' });
	});

	it('読み込みが終わらなければ、時間切れとして落とす', async () => {
		vi.useFakeTimers();
		const video = fakeVideo({});
		const promise = reasonOf(read(video, 15_000));
		await vi.advanceTimersByTimeAsync(15_000);
		expect(await promise).toMatchObject({ code: 'metadata', reason: 'timeout' });
		expect(video.onloadedmetadata).toBeNull();
		expect(video.onerror).toBeNull();
	});

	it('読み込みを明示的に始める', () => {
		const video = fakeVideo({});
		void read(video).catch(() => {});
		expect(video.load).toHaveBeenCalledTimes(1);
		expect(video.src).toMatch(/^blob:/);
		video.onerror?.();
	});

	it('loadedmetadata が来なくても、ほかのイベントで値がそろえば受け取る', async () => {
		const video = fakeVideo({});
		const promise = read(video);
		video.ondurationchange?.();
		Object.assign(video, { duration: 8.084, videoWidth: 886, videoHeight: 1920 });
		video.oncanplay?.();
		await expect(promise).resolves.toEqual({
			duration: 8.084,
			aspectRatio: { width: 886, height: 1920 },
		});
	});

	it('要素が5秒で答えなければ、ボックスを読んだ結果を使う', async () => {
		vi.useFakeTimers();
		const video = fakeVideo({});
		let result: unknown;
		void read(video, 15_000, async () => parsed).then((value) => (result = value));
		await vi.advanceTimersByTimeAsync(4_999);
		expect(result).toBeUndefined();
		await vi.advanceTimersByTimeAsync(1);
		expect(result).toEqual(parsed.metadata);
		expect(video.onloadedmetadata).toBeNull();
		expect(video.removeAttribute).toHaveBeenCalledWith('src');
	});

	it('ボックスの解析が5秒より後に終わっても、その時点で使う', async () => {
		vi.useFakeTimers();
		const video = fakeVideo({});
		let finishParse: (verdict: ContainerVerdict) => void = () => {};
		let result: unknown;
		void read(video, 15_000, () => new Promise((resolve) => (finishParse = resolve))).then(
			(value) => (result = value),
		);
		await vi.advanceTimersByTimeAsync(8_000);
		expect(result).toBeUndefined();
		finishParse(parsed);
		await vi.advanceTimersByTimeAsync(0);
		expect(result).toEqual(parsed.metadata);
	});

	it('5秒以内に要素が答えれば、要素の値を使う', async () => {
		vi.useFakeTimers();
		const video = fakeVideo({ duration: 3, videoWidth: 1080, videoHeight: 1920 });
		const promise = read(video, 15_000, async () => parsed);
		await vi.advanceTimersByTimeAsync(1_000);
		video.onloadedmetadata?.();
		await expect(promise).resolves.toEqual({
			duration: 3,
			aspectRatio: { width: 1080, height: 1920 },
		});
	});

	it('要素がデコードできないと答えたら、ボックスが読めても落とす', async () => {
		vi.useFakeTimers();
		const video = fakeVideo({});
		const promise = reasonOf(read(video, 15_000, async () => parsed));
		await vi.advanceTimersByTimeAsync(100);
		video.error = { code: 4, message: 'unsupported' };
		video.onerror?.();
		expect(await promise).toMatchObject({ reason: 'decode', mediaErrorCode: 4 });
	});

	it('ボックスで映像が無いと分かれば、5秒後にその理由で落とす', async () => {
		vi.useFakeTimers();
		const video = fakeVideo({});
		const promise = reasonOf(
			read(video, 15_000, async () => ({ ok: false, reason: 'no-picture' })),
		);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(await promise).toMatchObject({ code: 'metadata', reason: 'no-picture' });
	});

	it('ボックスも読めなければ、15秒で時間切れにする', async () => {
		vi.useFakeTimers();
		const video = fakeVideo({});
		let settled = false;
		const promise = reasonOf(read(video, 15_000, async () => undefined)).finally(
			() => (settled = true),
		);
		await vi.advanceTimersByTimeAsync(14_999);
		expect(settled).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		expect(await promise).toMatchObject({ code: 'metadata', reason: 'timeout' });
	});

	it('moov が末尾の MOV を要素が読めなくても、ボックスから長さと縦横を取る', async () => {
		vi.useFakeTimers();
		const video = fakeVideo({});
		const promise = readVideoMetadata(movFile(ftyp, mdat(4096), screenRecordingMoov(42)), {
			createVideo: () => video as unknown as MetadataVideo,
		});
		await vi.advanceTimersByTimeAsync(5_000);
		await expect(promise).resolves.toEqual({
			duration: 42,
			aspectRatio: { width: 886, height: 1920 },
		});
	});

	it('ボックスで読んだ長さも、10分の上限で落とす', async () => {
		vi.useFakeTimers();
		const video = fakeVideo({});
		const promise = read(video, 15_000, async () => ({
			ok: true,
			metadata: { duration: 601, aspectRatio: { width: 886, height: 1920 } },
		}));
		await vi.advanceTimersByTimeAsync(5_000);
		const metadata = await promise;
		expect(codeOf(() => checkVideoMetadata(metadata))).toBe('duration');
	});
});

describe('jobStatusOf', () => {
	it('reads both the flat response the service sends and the lexicon-wrapped form', () => {
		expect(jobStatusOf({ did: 'did:plc:a', jobId: 'job', state: 'JOB_STATE_CREATED' })).toEqual({
			did: 'did:plc:a',
			jobId: 'job',
			state: 'JOB_STATE_CREATED',
		});
		expect(jobStatusOf({ jobStatus: { jobId: 'job', state: 'JOB_STATE_ENCODING' } })?.jobId).toBe(
			'job',
		);
		expect(jobStatusOf({ error: 'InvalidRequest' })).toBeUndefined();
		expect(jobStatusOf(null)).toBeUndefined();
	});
});

describe('waitForVideoJob', () => {
	const blob = {
		$type: 'blob' as const,
		ref: { $link: 'bafkreivideo' },
		mimeType: 'video/mp4',
		size: 107296,
	};
	const respond = (jobStatus: unknown) => new Response(JSON.stringify({ jobStatus }));

	it('polls until the job completes and returns the stored blob', async () => {
		const states: string[] = [];
		const fetcher = vi
			.fn()
			.mockResolvedValueOnce(respond({ jobId: 'job', state: 'JOB_STATE_ENCODING', progress: 40 }))
			.mockRejectedValueOnce(new Error('network'))
			.mockResolvedValueOnce(respond({ jobId: 'job', state: 'JOB_STATE_COMPLETED', blob }));

		await expect(
			waitForVideoJob('job', {
				fetch: fetcher,
				intervalMs: 0,
				onState: (state) => states.push(state),
			}),
		).resolves.toEqual(blob);
		expect(fetcher).toHaveBeenCalledTimes(3);
		expect(String(fetcher.mock.calls[0][0])).toBe(
			'https://video.bsky.app/xrpc/app.bsky.video.getJobStatus?jobId=job',
		);
		expect(states).toEqual(['JOB_STATE_ENCODING']);
	});

	it('surfaces a failed job as a processing error', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(respond({ jobId: 'job', state: 'JOB_STATE_FAILED', message: 'bad' }));

		await expect(waitForVideoJob('job', { fetch: fetcher, intervalMs: 0 })).rejects.toMatchObject({
			code: 'processing',
			detail: 'bad',
		});
	});

	it('gives up after the timeout', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(respond({ jobId: 'job', state: 'JOB_STATE_ENCODING' }));

		await expect(
			waitForVideoJob('job', { fetch: fetcher, intervalMs: 0, timeoutMs: 0 }),
		).rejects.toMatchObject({ code: 'processing' });
	});
});

describe('phaseOfJobState', () => {
	it('shows only the stage, because the service progress resets per stage', () => {
		expect(phaseOfJobState('JOB_STATE_CREATED')).toBe('processing');
		expect(phaseOfJobState('JOB_STATE_ENCODING')).toBe('processing');
		expect(phaseOfJobState('JOB_STATE_UPLOADING')).toBe('finishing');
		expect(phaseOfJobState(undefined)).toBe('processing');
	});
});

describe('helpers', () => {
	it('builds the same playback URLs as the AppView', () => {
		expect(blueskyVideoUrls('did:plc:abc', 'bafkreix')).toEqual({
			playlist: 'https://video.bsky.app/watch/did%3Aplc%3Aabc/bafkreix/playlist.m3u8',
			thumbnail: 'https://video.bsky.app/watch/did%3Aplc%3Aabc/bafkreix/thumbnail.jpg',
		});
	});

	it('recognizes a missing OAuth scope so the UI can offer reauthorization', () => {
		expect(isMissingScopeError({ error: 'ScopeMissingError' })).toBe(true);
		expect(isMissingScopeError(new Error('Missing required scope "rpc:..."'))).toBe(true);
		expect(isMissingScopeError(new Error('fetch failed'))).toBe(false);
	});
});

describe('blobExistsOnPds', () => {
	it('asks the PDS for the blob and only looks at the status', async () => {
		const fetcher = vi.fn().mockResolvedValue(new Response('video', { status: 200 }));
		await expect(
			blobExistsOnPds('https://pds.example', 'did:plc:a', 'bafkreix', undefined, fetcher),
		).resolves.toBe(true);
		expect(String(fetcher.mock.calls[0][0])).toBe(
			'https://pds.example/xrpc/com.atproto.sync.getBlob?did=did%3Aplc%3Aa&cid=bafkreix',
		);
	});

	it('treats a missing blob or a network failure as gone', async () => {
		const missing = vi.fn().mockResolvedValue(new Response('{}', { status: 400 }));
		const broken = vi.fn().mockRejectedValue(new Error('network'));
		await expect(
			blobExistsOnPds('https://pds.example', 'did:plc:a', 'x', undefined, missing),
		).resolves.toBe(false);
		await expect(
			blobExistsOnPds('https://pds.example', 'did:plc:a', 'x', undefined, broken),
		).resolves.toBe(false);
	});
});

describe('uploadVideo の送信の失敗（UI-24）', () => {
	const agent = {
		com: {
			atproto: {
				server: { getServiceAuth: async () => ({ data: { token: 'test-placeholder' } }) },
			},
		},
	};
	const file = new File(['x'], 'a.mp4', { type: 'video/mp4' });

	function stubXhr(respond: (xhr: Record<string, unknown>) => void) {
		vi.stubGlobal(
			'XMLHttpRequest',
			class {
				upload = {};
				status = 0;
				response: unknown = null;
				open() {}
				setRequestHeader() {}
				send() {
					queueMicrotask(() => respond(this as unknown as Record<string, unknown>));
				}
			},
		);
		vi.stubGlobal('fetch', async () => Response.json({ canUpload: true }));
	}

	afterEach(() => vi.unstubAllGlobals());

	it('届かなければ、動画サービスを名指しできる', async () => {
		stubXhr((xhr) => (xhr.onerror as () => void)());
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const error = await uploadVideo(agent, 'did:plc:a', 'https://pds.example.com', file).catch(
			(cause: unknown) => cause,
		);
		expect(error).toBeInstanceOf(VideoUploadError);
		expect((error as VideoUploadError).code).toBe('upload');
		expect(describeFailure(error, '動画を送信できませんでした。').message).toBe(
			'動画を送信できませんでした。Blueskyのサーバー（video.bsky.app）に接続できないため、時間をおいて、もう一度お試しください。',
		);
	});

	it('5xx も接続できない失敗として扱う', async () => {
		stubXhr((xhr) => {
			xhr.status = 503;
			xhr.response = { message: 'down' };
			(xhr.onload as () => void)();
		});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const error = await uploadVideo(agent, 'did:plc:a', 'https://pds.example.com', file).catch(
			(cause: unknown) => cause,
		);
		expect(describeFailure(error, 'X。').message).toBe(
			'X。Blueskyのサーバー（video.bsky.app）に接続できないため、時間をおいて、もう一度お試しください。',
		);
	});
});
