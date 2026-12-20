import { failureMessage } from '$lib/errors/failure-message';
import { m } from '$lib/i18n/i18n.svelte';
import { userPdsServer } from '$lib/oauth/session.svelte';

export type PostSubmissionStage = 'image-upload' | 'link-card-upload' | 'record-create';

/** 投稿失敗を、利用者が再試行できる単位まで分類して保持する。 */
export class PostSubmissionError extends Error {
	constructor(
		readonly stage: PostSubmissionStage,
		cause: unknown,
	) {
		super(cause instanceof Error ? cause.message : 'Post submission failed', { cause });
		this.name = 'PostSubmissionError';
	}
}

/**
 * POST-09: 段階ごとの1文目に、失敗の分類（UI-24）に合った理由と次の行動を続ける。
 * 画像・リンクカード・投稿の保存は利用者の PDS へ送る（こっそりの AppView はエラーから分かる）。
 */
export function postSubmissionErrorMessage(error: unknown): string {
	const server = userPdsServer;
	if (!(error instanceof PostSubmissionError))
		return failureMessage(error, m.postFailedLead(), { server });
	if (error.stage === 'image-upload')
		return failureMessage(error, m.postImageUploadLead(), { server });
	if (error.stage === 'link-card-upload')
		return failureMessage(error, m.postLinkCardUploadLead(), { server });
	return failureMessage(error, m.postRecordCreateLead(), {
		rejected: m.postRecordRejected(),
		server,
	});
}
