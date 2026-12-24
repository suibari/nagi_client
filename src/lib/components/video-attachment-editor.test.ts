import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { ja } from '$lib/i18n/ja';
import type { VideoMetadataReason } from '$lib/video';
import { VideoAttachment } from '$lib/video-attachment.svelte';
import VideoAttachmentEditor from './VideoAttachmentEditor.svelte';

const failed = (reason?: VideoMetadataReason, mediaErrorCode?: number) => {
	const video = new VideoAttachment(new File(['x'], 'trim.MOV', { type: 'video/quicktime' }));
	video.status = 'error';
	video.error = 'metadata';
	video.metadataFailure = reason ? { reason, mediaErrorCode } : undefined;
	return render(VideoAttachmentEditor, { props: { video } }).body;
};

describe('VideoAttachmentEditor の読み込めない動画（MEDIA-08, #519）', () => {
	it('読み込めなかった理由を文言で伝える', () => {
		expect(failed('decode', 4)).toContain(
			'この動画を読み込めませんでした。このブラウザでは再生できない形式の可能性があります（MediaError 4）',
		);
		expect(failed('decode')).toContain(ja.videoErrorMetadataDecode({}));
		expect(failed('timeout')).toContain(ja.videoErrorMetadataTimeout);
		expect(failed('no-picture')).toContain(ja.videoErrorMetadataNoPicture);
		expect(failed('no-duration')).toContain(ja.videoErrorMetadataNoDuration);
	});

	it('理由が分からなければ今までの文言を出し、送り直しのボタンは出さない', () => {
		const body = failed();
		expect(body).toContain(ja.videoErrorMetadata);
		expect(body).not.toContain(ja.videoRetry);
	});
});
