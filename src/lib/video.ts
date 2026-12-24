/**
 * 動画添付。変換と配信は Bluesky の動画サービス（video.bsky.app）に任せる。
 *
 * 1. getUploadLimits で残り枠を確かめる（service auth の aud は video.bsky.app）
 * 2. uploadVideo へ送る（service auth の aud は利用者の PDS。サービスが代わりに uploadBlob する）
 * 3. getJobStatus を待ち、PDS に置かれた mp4 の blob を受け取る
 *
 * 再生は video.bsky.app/watch/{did}/{cid}/playlist.m3u8（AppView がビューで返す）。
 * Bluesky の投稿から参照されていない blob でも配信される（2026-10-09 実測）。
 */

import { readContainerMetadata, type ContainerVerdict } from './video-container';

export const VIDEO_SERVICE = 'https://video.bsky.app';
const VIDEO_SERVICE_DID = 'did:web:video.bsky.app';
/** Bluesky の動画アップロード上限（300MB）。 */
export const MAX_VIDEO_SIZE = 300_000_000;
export const MAX_VIDEO_DURATION_SECONDS = 600;
export const SUPPORTED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/mpeg'];
const JOB_POLL_INTERVAL_MS = 1_500;
const JOB_TIMEOUT_MS = 10 * 60_000;

/** AppView の blueskyVideoUrls と同じ形。編集直後の楽観反映に使う。 */
export function blueskyVideoUrls(did: string, cid: string) {
	const base = `${VIDEO_SERVICE}/watch/${encodeURIComponent(did)}/${encodeURIComponent(cid)}`;
	return { playlist: `${base}/playlist.m3u8`, thumbnail: `${base}/thumbnail.jpg` };
}

export type VideoErrorCode =
	| 'type'
	| 'size'
	| 'duration'
	| 'metadata'
	| 'limit'
	| 'scope'
	| 'upload'
	| 'processing'
	| 'aborted'
	| 'duplicate';

export class VideoUploadError extends Error {
	constructor(
		message: string,
		readonly code: VideoErrorCode,
		readonly detail?: string,
		options?: { cause?: unknown },
	) {
		super(message, options);
	}
}

export type VideoBlobRef = {
	$type: 'blob';
	ref: { $link: string };
	mimeType: string;
	size: number;
};

export type VideoMetadata = {
	duration: number;
	aspectRatio: { width: number; height: number };
};

/**
 * 送信の段階。送信中だけは実際に送ったバイト数で % が出せる。
 * 変換側の progress は「その段階の中での進み」で、エンコード中は 0 のまま動かず、
 * PDS への保存に入ると 70 へ飛ぶ（2026-10-09 実測）。全体の % としては使えないので、
 * 段階（変換中・仕上げ中）だけを伝える。
 */
export type UploadPhase =
	{ phase: 'uploading'; progress: number } | { phase: 'processing' } | { phase: 'finishing' };

/** getJobStatus の state を表示上の段階へ寄せる。PDS へ保存している段階だけ「仕上げ中」。 */
export function phaseOfJobState(state: string | undefined): 'processing' | 'finishing' {
	return state === 'JOB_STATE_UPLOADING' ? 'finishing' : 'processing';
}

/** 送る前に弾けるものは、ここで弾く（MIME と大きさ）。 */
export function checkVideoFile(file: Pick<File, 'type' | 'size'>) {
	if (!SUPPORTED_VIDEO_TYPES.includes(file.type))
		throw new VideoUploadError('Unsupported video type', 'type');
	if (file.size > MAX_VIDEO_SIZE) throw new VideoUploadError('Video is too large', 'size');
}

/** 動画を読み込めなかった理由（MEDIA-08）。 */
export type VideoMetadataReason = 'decode' | 'timeout' | 'no-picture' | 'no-duration';

export class VideoMetadataError extends VideoUploadError {
	constructor(
		message: string,
		readonly reason: VideoMetadataReason,
		/** onerror のときの MediaError.code。 */
		readonly mediaErrorCode?: number,
		detail?: string,
	) {
		super(message, 'metadata', detail);
	}
}

export function checkVideoMetadata(metadata: VideoMetadata) {
	if (!Number.isFinite(metadata.duration) || metadata.duration <= 0)
		throw new VideoMetadataError('Video duration is unavailable', 'no-duration');
	if (metadata.duration > MAX_VIDEO_DURATION_SECONDS)
		throw new VideoUploadError('Video is too long', 'duration');
}

const METADATA_TIMEOUT_MS = 15_000;
/**
 * `<video>` がこの時間で答えなければ、ボックスを直接読んだ結果を使う。
 * 手元のファイルなら要素は普通1秒もかからない。デコードできるかは要素でしか分からないので、
 * すぐには切り替えず、少し待ってからにする（media-processing design D2）。
 */
const CONTAINER_FALLBACK_MS = 5_000;

export type MetadataVideo = Pick<
	HTMLVideoElement,
	| 'duration'
	| 'videoWidth'
	| 'videoHeight'
	| 'error'
	| 'preload'
	| 'muted'
	| 'playsInline'
	| 'src'
	| 'onloadedmetadata'
	| 'ondurationchange'
	| 'onloadeddata'
	| 'oncanplay'
	| 'onresize'
	| 'onerror'
	| 'removeAttribute'
	| 'load'
>;

/** iOS で読み込みが始まるよう、見えない形で文書に付ける。外す関数を返す。 */
function attachHidden(video: MetadataVideo) {
	if (typeof HTMLVideoElement === 'undefined' || !(video instanceof HTMLVideoElement))
		return () => {};
	video.setAttribute('aria-hidden', 'true');
	Object.assign(video.style, {
		position: 'fixed',
		left: '0',
		top: '0',
		width: '1px',
		height: '1px',
		opacity: '0',
		pointerEvents: 'none',
	});
	document.body.append(video);
	return () => video.remove();
}

/**
 * <video> に読ませて長さと縦横を取る。デコードできない動画はここで落ちる。
 * 要素が答えないときは、MP4・MOV のボックスを直接読んだ結果で代える（MEDIA-08、#519）。
 */
export function readVideoMetadata(
	file: Blob,
	options: {
		createVideo?: () => MetadataVideo;
		attach?: (video: MetadataVideo) => () => void;
		readContainer?: (file: Blob) => Promise<ContainerVerdict | undefined>;
		timeoutMs?: number;
		fallbackMs?: number;
	} = {},
): Promise<VideoMetadata> {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(file);
		const video = options.createVideo?.() ?? document.createElement('video');
		let settled = false;
		let fallbackReady = false;
		let container: ContainerVerdict | undefined;
		const detach = (options.attach ?? attachHidden)(video);
		const done = () => {
			settled = true;
			clearTimeout(timer);
			clearTimeout(fallbackTimer);
			video.onloadedmetadata = null;
			video.ondurationchange = null;
			video.onloadeddata = null;
			video.oncanplay = null;
			video.onresize = null;
			video.onerror = null;
			video.removeAttribute('src');
			video.load();
			detach();
			URL.revokeObjectURL(url);
		};
		const finish = (result: VideoMetadata | VideoMetadataError) => {
			if (settled) return;
			done();
			if (result instanceof VideoMetadataError) reject(result);
			else resolve(result);
		};
		const fromContainer = (verdict: ContainerVerdict) =>
			verdict.ok
				? verdict.metadata
				: verdict.reason === 'no-picture'
					? new VideoMetadataError('Video has no picture', 'no-picture')
					: new VideoMetadataError('Video duration is unavailable', 'no-duration');
		const useContainer = () => {
			if (fallbackReady && container) finish(fromContainer(container));
		};
		const timer = setTimeout(
			() => finish(new VideoMetadataError('Timed out reading video metadata', 'timeout')),
			options.timeoutMs ?? METADATA_TIMEOUT_MS,
		);
		const fallbackTimer = setTimeout(() => {
			fallbackReady = true;
			useContainer();
		}, options.fallbackMs ?? CONTAINER_FALLBACK_MS);
		const elementMetadata = () => ({
			duration: video.duration,
			aspectRatio: { width: video.videoWidth, height: video.videoHeight },
		});
		// loadedmetadata より先に、あるいは代わりに来るイベントでも、値がそろっていれば受け取る。
		const tryComplete = () => {
			const metadata = elementMetadata();
			if (
				Number.isFinite(metadata.duration) &&
				metadata.duration > 0 &&
				metadata.aspectRatio.width &&
				metadata.aspectRatio.height
			)
				finish(metadata);
		};
		video.preload = 'metadata';
		video.muted = true;
		video.playsInline = true;
		video.onloadedmetadata = () => {
			const metadata = elementMetadata();
			if (!metadata.aspectRatio.width || !metadata.aspectRatio.height)
				finish(new VideoMetadataError('Video has no picture', 'no-picture'));
			else finish(metadata);
		};
		video.ondurationchange = tryComplete;
		video.onloadeddata = tryComplete;
		video.oncanplay = tryComplete;
		video.onresize = tryComplete;
		video.onerror = () => {
			const error = video.error;
			finish(
				new VideoMetadataError(
					'Could not read video',
					'decode',
					error?.code || undefined,
					error?.message || undefined,
				),
			);
		};
		video.src = url;
		video.load();
		(options.readContainer ?? readContainerMetadata)(file)
			.catch(() => undefined)
			.then((verdict) => {
				container = verdict;
				useContainer();
			});
	});
}

/** PDS が service auth を拒んだのが権限不足かどうか。古いセッションは再認可で直る。 */
export function isMissingScopeError(error: unknown) {
	const text = [(error as { error?: unknown })?.error, (error as { message?: unknown })?.message]
		.filter((value): value is string => typeof value === 'string')
		.join(' ');
	return /scope/i.test(text);
}

export type ServiceAuthAgent = {
	com: {
		atproto: {
			server: {
				getServiceAuth(params: {
					aud: string;
					lxm: string;
					exp?: number;
				}): Promise<{ data: { token: string } }>;
			};
		};
	};
};

async function serviceAuth(agent: ServiceAuthAgent, aud: string, lxm: string) {
	try {
		const { data } = await agent.com.atproto.server.getServiceAuth({
			aud,
			lxm,
			exp: Math.floor(Date.now() / 1000) + 30 * 60,
		});
		return data.token;
	} catch (cause) {
		throw new VideoUploadError(
			'Could not get service auth',
			isMissingScopeError(cause) ? 'scope' : 'upload',
			cause instanceof Error ? cause.message : undefined,
			{ cause },
		);
	}
}

type JobStatus = {
	jobId?: string;
	state?: string;
	progress?: number;
	blob?: VideoBlobRef;
	error?: string;
	message?: string;
};

/**
 * uploadVideo の応答から jobStatus を取り出す。lexicon では { jobStatus } で包まれるが、
 * 実際のサービスは平らな形で返す（2026-10-09 実測）。409（同じ動画の再送）も jobId を返す。
 */
export function jobStatusOf(body: unknown): JobStatus | undefined {
	if (!body || typeof body !== 'object') return undefined;
	const wrapped = (body as { jobStatus?: unknown }).jobStatus;
	const status = (wrapped && typeof wrapped === 'object' ? wrapped : body) as JobStatus;
	return typeof status.jobId === 'string' ? status : undefined;
}

const delay = (ms: number, signal?: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		if (signal?.aborted) return reject(new VideoUploadError('Aborted', 'aborted'));
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener(
			'abort',
			() => {
				clearTimeout(timer);
				reject(new VideoUploadError('Aborted', 'aborted'));
			},
			{ once: true },
		);
	});

/** 変換が終わるまで getJobStatus を見る。完了すると PDS に置かれた blob が返る。 */
export async function waitForVideoJob(
	jobId: string,
	options: {
		fetch?: typeof fetch;
		signal?: AbortSignal;
		onState?: (state: string) => void;
		intervalMs?: number;
		timeoutMs?: number;
	} = {},
): Promise<VideoBlobRef> {
	const fetcher = options.fetch ?? fetch;
	const deadline = Date.now() + (options.timeoutMs ?? JOB_TIMEOUT_MS);
	const url = new URL('/xrpc/app.bsky.video.getJobStatus', VIDEO_SERVICE);
	url.searchParams.set('jobId', jobId);
	while (Date.now() < deadline) {
		let status: JobStatus | undefined;
		try {
			const response = await fetcher(url, { signal: options.signal });
			if (response.ok) status = jobStatusOf(await response.json());
		} catch (cause) {
			if (options.signal?.aborted) throw new VideoUploadError('Aborted', 'aborted');
			// 一時的な通信エラーは次の問い合わせで回復する。
			void cause;
		}
		if (status?.state === 'JOB_STATE_COMPLETED') {
			if (status.blob?.ref?.$link) return status.blob;
			throw new VideoUploadError('Processed video has no blob', 'processing');
		}
		if (status?.state === 'JOB_STATE_FAILED')
			throw new VideoUploadError(
				'Video processing failed',
				'processing',
				status.message ?? status.error,
			);
		if (typeof status?.state === 'string') options.onState?.(status.state);
		await delay(options.intervalMs ?? JOB_POLL_INTERVAL_MS, options.signal);
	}
	throw new VideoUploadError('Video processing timed out', 'processing');
}

/** XHR で送る。fetch では送信の進捗が取れないため。 */
function postVideo(
	url: URL,
	token: string,
	file: Blob,
	onProgress: (progress: number) => void,
	signal?: AbortSignal,
): Promise<{ status: number; body: unknown }> {
	return new Promise((resolve, reject) => {
		const xhr = new XMLHttpRequest();
		xhr.open('POST', url);
		xhr.setRequestHeader('Authorization', `Bearer ${token}`);
		xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
		xhr.responseType = 'json';
		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
		};
		xhr.onload = () => resolve({ status: xhr.status, body: xhr.response });
		// XHR の失敗は理由も宛先も持たないので、fetch の失敗と同じ形にして分類させる（UI-24）。
		xhr.onerror = () =>
			reject(
				new VideoUploadError('Video upload failed', 'upload', undefined, {
					cause: Object.assign(new Error('Network error'), { request: { url: String(url) } }),
				}),
			);
		xhr.onabort = () => reject(new VideoUploadError('Aborted', 'aborted'));
		signal?.addEventListener('abort', () => xhr.abort(), { once: true });
		xhr.send(file);
	});
}

/**
 * 動画を video.bsky.app に送り、変換済み mp4 の blob を受け取る。
 * pdsUrl は利用者の PDS（OAuth の token info の aud）。
 */
export async function uploadVideo(
	agent: ServiceAuthAgent,
	did: string,
	pdsUrl: string,
	file: File,
	options: { signal?: AbortSignal; onPhase?: (phase: UploadPhase) => void } = {},
): Promise<VideoBlobRef> {
	const limitsToken = await serviceAuth(agent, VIDEO_SERVICE_DID, 'app.bsky.video.getUploadLimits');
	const limits = await fetch(new URL('/xrpc/app.bsky.video.getUploadLimits', VIDEO_SERVICE), {
		headers: { Authorization: `Bearer ${limitsToken}` },
		signal: options.signal,
	})
		.then((response) => (response.ok ? response.json() : undefined))
		.catch(() => undefined);
	if (limits && limits.canUpload === false)
		throw new VideoUploadError('Video upload limit reached', 'limit', limits.message);
	if (typeof limits?.remainingDailyBytes === 'number' && file.size > limits.remainingDailyBytes)
		throw new VideoUploadError('Video upload limit reached', 'limit', limits.message);

	const uploadToken = await serviceAuth(
		agent,
		`did:web:${new URL(pdsUrl).host}`,
		'com.atproto.repo.uploadBlob',
	);
	const url = new URL('/xrpc/app.bsky.video.uploadVideo', VIDEO_SERVICE);
	url.searchParams.set('did', did);
	url.searchParams.set('name', `${crypto.randomUUID()}.${extensionOf(file.type)}`);
	options.onPhase?.({ phase: 'uploading', progress: 0 });
	const { status, body } = await postVideo(
		url,
		uploadToken,
		file,
		(progress) => options.onPhase?.({ phase: 'uploading', progress }),
		options.signal,
	);
	const job = jobStatusOf(body);
	const detail = (body as { message?: string } | null)?.message;
	const cause = Object.assign(new Error(`Video upload failed (${status})`), {
		status,
		request: { url: String(url) },
	});
	// 409 は同じ動画を以前にも送ったとき。サービスは変換し直さず、前回の blob を返す。
	const duplicate = status === 409;
	if (!job?.jobId) {
		if (duplicate) throw new VideoUploadError('Video was already uploaded', 'duplicate', detail);
		throw new VideoUploadError('Video upload failed', 'upload', detail, { cause });
	}
	if (status >= 400 && !duplicate)
		throw new VideoUploadError('Video upload failed', 'upload', detail, { cause });
	let blob: VideoBlobRef;
	if (job.state === 'JOB_STATE_COMPLETED' && job.blob?.ref?.$link) blob = job.blob;
	else {
		options.onPhase?.({ phase: 'processing' });
		blob = await waitForVideoJob(job.jobId, {
			signal: options.signal,
			onState: (state) => options.onPhase?.({ phase: phaseOfJobState(state) }),
		});
	}
	// 前回の投稿を消していると、PDS 側の blob も消えていて、投稿の保存が BlobNotFound で
	// 失敗する（2026-10-10 実例）。投稿ボタンを押す前に、ここで理由を出して止める。
	if (duplicate && !(await blobExistsOnPds(pdsUrl, did, blob.ref.$link, options.signal)))
		throw new VideoUploadError('Video was already uploaded', 'duplicate', detail);
	return blob;
}

/**
 * PDS にその blob がまだあるか。getBlob は本体まで返すので、応答の見出しだけ見て切る。
 * 投稿から参照されていない一時 blob も「無い」扱いになるが、その場合も投稿は保存できない。
 */
export async function blobExistsOnPds(
	pdsUrl: string,
	did: string,
	cid: string,
	signal?: AbortSignal,
	fetcher: typeof fetch = fetch,
): Promise<boolean> {
	const url = new URL('/xrpc/com.atproto.sync.getBlob', pdsUrl);
	url.searchParams.set('did', did);
	url.searchParams.set('cid', cid);
	const controller = new AbortController();
	signal?.addEventListener('abort', () => controller.abort(), { once: true });
	try {
		const response = await fetcher(url, { signal: controller.signal });
		return response.ok;
	} catch {
		if (signal?.aborted) throw new VideoUploadError('Aborted', 'aborted');
		return false;
	} finally {
		controller.abort();
	}
}

function extensionOf(type: string) {
	if (type === 'video/quicktime') return 'mov';
	if (type === 'video/webm') return 'webm';
	if (type === 'video/mpeg') return 'mpeg';
	return 'mp4';
}
