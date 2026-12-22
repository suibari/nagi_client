<script lang="ts">
	import { isAuthorizationError } from '$lib/api/appview';
	import type { EmojiCommentView } from '$lib/api/types';
	import { createEmojiComment } from '$lib/atproto/records';
	import { EMOJI_COMMENT_MAX_GRAPHEMES, emojiCommentTextStatus } from '$lib/emoji/commentText';
	import { coversEmojiComments } from '$lib/emoji/comments';
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import { m } from '$lib/i18n/i18n.svelte';
	import { languagePreferences } from '$lib/i18n/languagePreferences.svelte';
	import { session, userPdsServer } from '$lib/oauth/session.svelte';
	import { myProfile } from '$lib/profile/me.svelte';
	import { isMissingScopeError } from '$lib/video';
	import Button from './Button.svelte';
	import PermissionRefreshButton from './PermissionRefreshButton.svelte';
	import ServiceStatusLink from './ServiceStatusLink.svelte';

	/**
	 * えもじずかんのコメントの入力欄（EMOJI-20）。ログイン中だけ出す。
	 * 権限は本文を打つ前に確かめ、無ければ再認可を促す（リダイレクトで本文を失わないため）。
	 */
	let { emojiUri, onposted }: { emojiUri: string; onposted: (comment: EmojiCommentView) => void } =
		$props();

	let text = $state('');
	let busy = $state(false);
	let error = $state<ErrorText>('');
	/** トークンの scope を読めなかったときは undefined のままにし、書いてみて断られたら促す。 */
	let missingScope = $state(false);

	const status = $derived(emojiCommentTextStatus(text));
	const tooLong = $derived(status.reason === 'tooLong' || status.reason === 'tooManyBytes');
	const canSubmit = $derived(!busy && !missingScope && status.ok);

	$effect(() => {
		const current = $session;
		missingScope = false;
		if (!current) return;
		let alive = true;
		void current
			.getTokenInfo()
			.then((info) => {
				if (alive && typeof info.scope === 'string')
					missingScope = !coversEmojiComments(info.scope);
			})
			.catch(() => {});
		return () => {
			alive = false;
		};
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const current = $session;
		if (!canSubmit || !current) return;
		busy = true;
		error = '';
		try {
			const written = text.trim();
			const response = await createEmojiComment(emojiUri, written);
			const profile = myProfile.current;
			onposted({
				$type: 'com.suibari.nagi.getEmojiComments#commentView',
				uri: response.data.uri,
				cid: response.data.cid,
				author: {
					did: current.did,
					handle: profile?.handle ?? '',
					displayName: profile?.displayName,
					avatar: profile?.avatar,
				},
				text: written,
				langs: [languagePreferences.postLanguage],
				createdAt: new Date().toISOString(),
			});
			text = '';
		} catch (cause) {
			if (isAuthorizationError(cause) || isMissingScopeError(cause)) missingScope = true;
			else error = describeFailure(cause, m.emojiCommentSendLead(), { server: userPdsServer });
		} finally {
			busy = false;
		}
	}
</script>

<form class="emoji-comment-form" onsubmit={submit} data-testid="emoji-comment-form">
	<label class="field">
		<span class="visually-hidden">{m.emojiCommentInputLabel()}</span>
		<textarea
			bind:value={text}
			rows="2"
			placeholder={m.emojiCommentPlaceholder()}
			aria-invalid={tooLong}
			aria-describedby="emoji-comment-count emoji-comment-storage"
			disabled={busy}
		></textarea>
	</label>
	<div class="form-row">
		<span id="emoji-comment-count" class="count" class:over={tooLong} aria-live="polite"
			>{tooLong
				? m.emojiCommentTooLong({ max: EMOJI_COMMENT_MAX_GRAPHEMES })
				: m.emojiCommentCount({ n: status.graphemes, max: EMOJI_COMMENT_MAX_GRAPHEMES })}</span
		>
		<Button variant="primary" size="sm" type="submit" disabled={!canSubmit}
			>{busy ? m.emojiCommentSending() : m.emojiCommentSubmit()}</Button
		>
	</div>
	{#if missingScope}
		<div class="reauth" role="alert">
			<p>{m.emojiCommentReauthNote()}</p>
			<PermissionRefreshButton />
		</div>
	{/if}
	{#if error}<p class="error" role="alert">{errorTextMessage(error)}</p>
		<ServiceStatusLink failure={error} />{/if}
	<p id="emoji-comment-storage" class="storage-note">{m.emojiCommentStorageNote()}</p>
</form>

<style>
	.emoji-comment-form {
		display: grid;
		gap: 0.4rem;
	}
	.field {
		display: grid;
	}
	textarea {
		inline-size: 100%;
		min-block-size: 3.6rem;
		padding: 0.55rem 0.7rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		color: inherit;
		font: inherit;
		font-size: 0.92rem;
		line-height: 1.6;
		resize: vertical;
	}
	textarea[aria-invalid='true'] {
		border-color: var(--danger);
	}
	.form-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
	}
	.count {
		color: var(--text-faint);
		font-size: 0.75rem;
	}
	.count.over {
		color: var(--danger);
	}
	.reauth {
		display: grid;
		gap: 0.4rem;
		justify-items: start;
		padding: 0.6rem 0.75rem;
		border-radius: var(--r-md);
		background: var(--bg);
		font-size: 0.82rem;
	}
	.reauth p,
	.error,
	.storage-note {
		margin: 0;
	}
	.error {
		color: var(--danger);
		font-size: 0.78rem;
	}
	.storage-note {
		color: var(--text-faint);
		font-size: 0.75rem;
		line-height: 1.6;
	}
	.visually-hidden {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
