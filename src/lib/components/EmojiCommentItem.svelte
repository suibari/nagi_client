<script lang="ts">
	import type { EmojiCommentView } from '$lib/api/types';
	import { deleteEmojiComment } from '$lib/atproto/records';
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import { dateLocale, m } from '$lib/i18n/i18n.svelte';
	import { session, userPdsServer } from '$lib/oauth/session.svelte';
	import AvatarLink from './AvatarLink.svelte';
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import TranslateToggle from './TranslateToggle.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * えもじずかんのコメント1件（EMOJI-18）。自分のものは削除だけ、他人のものは通報だけを出す（EMOJI-20・MOD-11）。
	 */
	let {
		comment,
		pending = false,
		onremoved,
		onreport,
	}: {
		comment: EmojiCommentView;
		/** 書いた直後で、AppView の一覧にまだ載っていない自分のコメント。 */
		pending?: boolean;
		onremoved: (uri: string) => void;
		onreport: (comment: EmojiCommentView) => void;
	} = $props();

	const own = $derived($session?.did === comment.author.did);
	let confirming = $state(false);
	let deleting = $state(false);
	let error = $state<ErrorText>('');

	const postedAt = $derived(
		new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'medium' }).format(
			new Date(comment.createdAt),
		),
	);

	async function remove() {
		if (deleting) return;
		deleting = true;
		error = '';
		try {
			await deleteEmojiComment(comment.uri, comment.cid);
			onremoved(comment.uri);
		} catch (cause) {
			error = describeFailure(cause, m.emojiCommentDeleteLead(), { server: userPdsServer });
		} finally {
			deleting = false;
		}
	}
</script>

<li class="emoji-comment" class:pending data-testid="emoji-comment">
	<div class="comment-head">
		<AvatarLink actor={comment.author} size="small" showName className="comment-author" />
		<time class="comment-time" datetime={comment.createdAt}>{postedAt}</time>
		{#if own}
			<div class="comment-actions">
				{#if confirming}
					<span class="confirm-text">{m.emojiCommentDeleteConfirm()}</span>
					<button type="button" class="action danger" disabled={deleting} onclick={remove}
						>{m.emojiCommentDeleteYes()}</button
					>
					<button
						type="button"
						class="action"
						disabled={deleting}
						onclick={() => {
							confirming = false;
							error = '';
						}}>{m.emojiCommentDeleteNo()}</button
					>
				{:else}
					<button type="button" class="action" onclick={() => (confirming = true)}
						><Icon name="trash" size={13} /><span>{m.emojiCommentDelete()}</span></button
					>
				{/if}
			</div>
		{:else if $session}
			<div class="comment-actions">
				<button type="button" class="action" onclick={() => onreport(comment)}
					><Icon name="flag" size={13} /><span>{m.emojiCommentReport()}</span></button
				>
			</div>
		{/if}
	</div>
	<div class="comment-body">
		<!-- コメントはプレーンテキスト。URL もリンクにしない（EMOJI-18）。仮のコメントは訳さない。 -->
		<TranslateToggle
			uri={comment.uri}
			cid={comment.cid}
			text={comment.text}
			langs={comment.langs}
			plain
			disabled={pending}
		/>
	</div>
	{#if pending}<p class="pending-note">{m.emojiCommentPendingNote()}</p>{/if}
	{#if error}<p class="error" role="alert">{errorTextMessage(error)}</p>
		<ServiceStatusLink failure={error} />{/if}
</li>

<style>
	.emoji-comment {
		display: grid;
		gap: 0.3rem;
		padding-block: 0.65rem;
		border-bottom: 1px solid var(--line);
		list-style: none;
	}
	.comment-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.2rem 0.6rem;
		min-inline-size: 0;
		font-size: 0.85rem;
		font-weight: 700;
	}
	.comment-head :global(.comment-author) {
		display: inline-flex;
		min-inline-size: 0;
	}
	.comment-time {
		color: var(--text-faint);
		font-size: 0.75rem;
		font-weight: 400;
	}
	.comment-body {
		padding-inline-start: 2.4rem;
		font-size: 0.92rem;
		line-height: 1.7;
		overflow-wrap: anywhere;
	}
	.pending .comment-body {
		color: var(--text-sub);
	}
	.pending-note {
		margin: 0;
		padding-inline-start: 2.4rem;
		color: var(--text-muted);
		font-size: 0.75rem;
	}
	.comment-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.6rem;
		margin-inline-start: auto;
		font-size: 0.75rem;
		font-weight: 400;
	}
	.confirm-text {
		color: var(--text-sub);
	}
	.action {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		min-block-size: 28px;
		padding: 0 0.2rem;
		border: 0;
		background: none;
		color: var(--text-muted);
		font-size: 0.75rem;
	}
	.action:hover:not(:disabled) {
		color: var(--text-sub);
		text-decoration: underline;
	}
	.action.danger {
		color: var(--danger, #c0392b);
		font-weight: 700;
	}
	.error {
		margin: 0;
		color: var(--danger, #c0392b);
		font-size: 0.78rem;
	}
</style>
