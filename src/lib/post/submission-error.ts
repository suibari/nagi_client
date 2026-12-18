import { failureMessage } from '$lib/errors/failure-message';
import { m } from '$lib/i18n/i18n.svelte';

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

/** POST-09: 段階ごとの1文目に、失敗の分類（UI-24）に合った理由と次の行動を続ける。 */
export function postSubmissionErrorMessage(error: unknown): string {
	if (!(error instanceof PostSubmissionError)) return failureMessage(error, m.postFailedLead());
	if (error.stage === 'image-upload') return failureMessage(error, m.postImageUploadLead());
	if (error.stage === 'link-card-upload') return failureMessage(error, m.postLinkCardUploadLead());
	return failureMessage(error, m.postRecordCreateLead(), { rejected: m.postRecordRejected() });
}
