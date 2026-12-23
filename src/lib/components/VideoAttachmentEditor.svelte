<script lang="ts">
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import { reauthFailure } from '$lib/oauth/reauthorize-failure';
	import Button from '$lib/components/Button.svelte';
	import { onDestroy } from 'svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import { session, signIn, userPdsServer } from '$lib/oauth/session.svelte';
	import { grantedOptIns } from '$lib/optin/scope-optin';
	import type { VideoErrorCode } from '$lib/video';
	import { VideoAttachment } from '$lib/video-attachment.svelte';
	import ContentWarningMask from './ContentWarningMask.svelte';
	import Spinner from './Spinner.svelte';
	import Icon from './shell/Icon.svelte';

	let {
		video = $bindable(),
		disabled = false,
	}: {
		video: VideoAttachment | undefined;
		disabled?: boolean;
	} = $props();
	let tracked: VideoAttachment | undefined;

	// 外された・差し替えられた動画は送信を止め、プレビューの URL を解放する。
	$effect(() => {
		if (tracked && tracked !== video) tracked.dispose();
		tracked = video;
	});
	onDestroy(() => tracked?.dispose());

	const errorMessages: Record<VideoErrorCode, () => ErrorText> = {
		type: m.videoErrorType,
		size: m.videoErrorSize,
		duration: m.videoErrorDuration,
		metadata: () => metadataMessage(video?.metadataFailure),
		limit: m.videoErrorLimit,
		scope: m.videoErrorScope,
		// 送信の失敗は UI-24 の分類で出す。動画サービスか、送信の許可を出す利用者のサーバー。
		upload: () => describeFailure(video?.failure, m.videoUploadLead(), { server: userPdsServer }),
		processing: m.videoErrorProcessing,
		aborted: () => m.failureRetry({ lead: m.videoUploadLead() }),
		duplicate: m.videoErrorDuplicate,
	};
	function metadataMessage(failure: VideoAttachment['metadataFailure']) {
		if (failure?.reason === 'decode')
			return m.videoErrorMetadataDecode({ code: failure.mediaErrorCode });
		if (failure?.reason === 'timeout') return m.videoErrorMetadataTimeout();
		if (failure?.reason === 'no-picture') return m.videoErrorMetadataNoPicture();
		if (failure?.reason === 'no-duration') return m.videoErrorMetadataNoDuration();
		return m.videoErrorMetadata();
	}
	const errorMessage = $derived(
		video?.status === 'error' && video.error ? errorMessages[video.error]() : '',
	);
	const status = $derived.by(() => {
		if (!video) return '';
		if (video.status === 'preparing') return m.videoPreparing();
		if (video.status === 'uploading') return m.videoUploading({ progress: video.progress });
		if (video.status === 'processing') return m.videoProcessing();
		if (video.status === 'finishing') return m.videoFinishing();
		if (video.status === 'ready') return m.videoReady();
		return '';
	});
	// 送り直して直るのは通信と変換の失敗だけ。形式や長さの誤りは選び直してもらう。
	const retryable = $derived(
		video?.error === 'upload' || video?.error === 'processing' || video?.error === 'aborted',
	);

	function setAlt(alt: string) {
		if (!video) return;
		video.alt = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(alt)]
			.slice(0, 1000)
			.map((segment) => segment.segment)
			.join('');
	}

	function retry() {
		if (!video) return;
		const next = new VideoAttachment(video.file);
		next.alt = video.alt;
		next.contentWarning = video.contentWarning;
		video = next;
		void next.start();
	}

	// 投稿モーダルは閉じても Composer を残すので、閉じるだけなら送信は続く。
	// 失われるのは再読み込みとタブを閉じたときだけなので、そこで離脱確認を出す。
	function beforeunload(event: BeforeUnloadEvent) {
		if (!video?.inFlight) return;
		event.preventDefault();
		event.returnValue = m.videoLeaveWarning();
	}

	let reauthError = $state<ErrorText>('');

	async function reauthorize() {
		if (!$session) return;
		reauthError = '';
		try {
			await signIn($session.did, { ...(await grantedOptIns()), refreshPermissions: true });
		} catch (cause) {
			reauthError = reauthFailure(cause);
		}
	}
</script>

<svelte:window onbeforeunload={beforeunload} />

{#if video}
	<div class="video-attachment">
		<!-- 添付欄は高さが限られていてスクロールする。状態はプレビューの上に重ね、
		     スクロールしなくても進み具合が見えるようにする。 -->
		<div
			class="video-attachment-preview"
			style:aspect-ratio={video.aspectRatio
				? `${video.aspectRatio.width} / ${video.aspectRatio.height}`
				: '16 / 9'}
		>
			{#if video.contentWarning}
				<ContentWarningMask kind="image" interactive={false}>
					<!-- svelte-ignore a11y_media_has_caption -->
					<video src={video.previewUrl} muted preload="metadata"></video>
				</ContentWarningMask>
			{:else}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video src={video.previewUrl} muted preload="metadata" playsinline></video>
			{/if}
			<button
				class="attachment-remove"
				type="button"
				aria-label={m.videoRemove()}
				{disabled}
				onclick={() => (video = undefined)}><Icon name="close" size={16} /></button
			>
			{#if video.status === 'error' && video.error}
				{@const failure = video.error === 'scope' && reauthError ? reauthError : errorMessage}
				<div class="video-attachment-status failed">
					<span class="video-attachment-message" role="alert"
						><Icon name="warning" size={14} />{errorTextMessage(failure)}</span
					>
					<ServiceStatusLink {failure} onDark />
					{#if video.error === 'scope'}
						<Button variant="secondary" size="sm" type="button" onclick={() => void reauthorize()}
							>{m.videoReauthorize()}</Button
						>
					{:else if retryable}
						<Button variant="secondary" size="sm" type="button" {disabled} onclick={retry}
							>{m.videoRetry()}</Button
						>
					{/if}
				</div>
			{:else}
				<div class="video-attachment-status" class:done={video.ready} aria-live="polite">
					<span class="video-attachment-message">
						{#if video.ready}<Icon name="check" size={14} />{:else}<Spinner
								inline
								size="sm"
								decorative
							/>{/if}
						{status}
					</span>
					{#if !video.ready}
						<!-- % が分かるのは送信中だけ。確認・変換・仕上げは終わりの見えないバーにする。
						     value に undefined を渡しても value="0" が残るので、要素ごと分ける。 -->
						{#if video.status === 'uploading'}
							<progress max="100" value={video.progress}></progress>
						{:else}
							<progress></progress>
						{/if}
					{/if}
				</div>
			{/if}
		</div>
		<label>
			<span>{m.videoAltLabel()}</span>
			<input
				type="text"
				value={video.alt}
				maxlength="10000"
				{disabled}
				oninput={(event) => setAlt((event.currentTarget as HTMLInputElement).value)}
				placeholder={m.videoAltPlaceholder()}
			/>
		</label>
		<p class="video-attachment-note">{m.videoServiceNote()}</p>
	</div>
{/if}

<style>
	.video-attachment {
		display: grid;
		gap: 8px;
		margin-top: 8px;
	}
	.video-attachment-preview {
		position: relative;
		width: min(100%, 280px);
		max-height: 158px;
		overflow: hidden;
		border-radius: 12px;
		background: #000;
	}
	.video-attachment-preview video {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	.video-attachment-preview :global(.cw-mask) {
		height: 100%;
	}
	.video-attachment-status {
		position: absolute;
		inset: auto 0 0;
		display: grid;
		gap: 5px;
		padding: 7px 9px 8px;
		background: rgb(0 0 0 / 72%);
		color: white;
		font-size: 12px;
	}
	.video-attachment-status.done {
		padding-block: 5px;
	}
	.video-attachment-status.failed {
		background: rgb(120 20 20 / 88%);
	}
	.video-attachment-message {
		display: flex;
		gap: 6px;
		align-items: center;
		line-height: 1.35;
	}
	.video-attachment-status progress {
		width: 100%;
		height: 4px;
		accent-color: var(--accent);
	}
	.video-attachment-status :global(.btn) {
		justify-self: start;
	}
	.video-attachment label {
		display: grid;
		gap: 4px;
		font-size: 13px;
	}
	.video-attachment-note {
		margin: 0;
		color: var(--text-muted);
		font-size: 12px;
	}
</style>
