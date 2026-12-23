<script lang="ts">
	import { errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import { reauthFailure } from '$lib/oauth/reauthorize-failure';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import {
		ApiRequestError,
		createReport,
		getReactionSenders,
		isAuthorizationError,
		type ReportReason,
	} from '$lib/api/appview';
	import type {
		ActorView,
		ContentMuteType,
		EmojiCommentView,
		EmojiView,
		PostView,
		ReactionSenderView,
	} from '$lib/api/types';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { muteSession } from '$lib/mute/session-scope';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session, setOAuthReturnTo, signIn } from '$lib/oauth/session.svelte';
	import { grantedOptIns } from '$lib/optin/scope-optin';
	import Avatar from './Avatar.svelte';
	import Button from './Button.svelte';

	/**
	 * 投稿（botたんの投稿を含む）や、自分の投稿に付いたリアクションを運営に伝える。
	 * 届くのは運営の Discord だけで、相手には知らされない。
	 */
	let {
		post,
		emoji,
		emojiComment,
		reactionMode = false,
		onclose,
	}: {
		/** 通報する投稿。emoji を渡すときは不要。 */
		post?: PostView;
		/** カスタム絵文字そのものの通報（MOD-08）。 */
		emoji?: EmojiView;
		/** えもじずかんのコメントの通報（MOD-11）。「自分には表示しない」は出さない。 */
		emojiComment?: EmojiCommentView;
		/** リアクションの通報（自分の投稿に付いたもの）。送り手は AppView の全件から選ぶ（MOD-04）。 */
		reactionMode?: boolean;
		onclose: () => void;
	} = $props();

	const COMMENT_MAX = 1000;
	const kind = $derived(
		emoji
			? 'emoji'
			: emojiComment
				? 'emojiComment'
				: reactionMode
					? 'reaction'
					: post?.isBot
						? 'bot'
						: 'post',
	);

	// 表示中の reactions は5人までしか入らず、ミュートした相手も除かれているので使わない。
	let senders = $state<ReactionSenderView[] | undefined>();
	let sendersError = $state(false);

	/** 誰が・どの絵文字を付けたか。自分のリアクションは選べない。 */
	const reactors = $derived(
		(senders ?? [])
			.filter((sender) => sender.actor.did !== $session?.did)
			.map((sender): { actor: ActorView; emojis: string[] } => ({
				actor: sender.actor,
				emojis: sender.reactions.map((reaction) =>
					reaction.bluemoji ? `:${reaction.bluemoji.name.replace(/^:|:$/g, '')}:` : reaction.emoji,
				),
			})),
	);

	const reasonOptions = $derived<{ id: ReportReason; label: () => string }[]>(
		kind === 'bot'
			? [
					{ id: 'botResponse', label: m.reportReasonBotResponse },
					{ id: 'sensitive', label: m.reportReasonSensitive },
					{ id: 'other', label: m.reportReasonOther },
				]
			: kind === 'reaction'
				? [
						{ id: 'harassment', label: m.reportReasonHarassment },
						{ id: 'spam', label: m.reportReasonSpam },
						{ id: 'other', label: m.reportReasonOther },
					]
				: kind === 'emoji'
					? [
							{ id: 'sensitive', label: m.reportReasonSensitive },
							{ id: 'harassment', label: m.reportReasonHarassment },
							{ id: 'spam', label: m.reportReasonSpam },
							{ id: 'other', label: m.reportReasonOther },
						]
					: [
							{ id: 'harassment', label: m.reportReasonHarassment },
							{ id: 'spam', label: m.reportReasonSpam },
							{ id: 'sensitive', label: m.reportReasonSensitive },
							{ id: 'other', label: m.reportReasonOther },
						],
	);

	let reason = $state<ReportReason | undefined>(undefined);
	// MOD-06: botたんの返答へのFBは改善の材料を送る用途なので、最初は表示したままにする。
	// コメント単位のミュートは無いので、コメントの通報では非表示の選択肢を出さない（MOD-11）。
	const canHideForMe = $derived(kind !== 'emojiComment');
	// svelte-ignore state_referenced_locally
	let hideForMe = $state(kind !== 'bot' && kind !== 'emojiComment');
	let muteFailed = $state(false);

	/** リアクションのミュートは送り手と投稿の組に結び付ける。 */
	function muteTarget(): { type: ContentMuteType; subject: string } | undefined {
		if (emoji) return { type: 'emoji', subject: emoji.uri };
		if (!post) return undefined;
		if (reactionMode)
			return reactorDid ? { type: 'reaction', subject: `${reactorDid} ${post.uri}` } : undefined;
		return { type: 'post', subject: post.uri };
	}
	let reactorDid = $state<string | undefined>(undefined);
	let comment = $state('');
	let busy = $state(false);
	let error = $state<ErrorText>('');
	let needsAuthorization = $state(false);
	let sent = $state(false);
	let dialog = $state<HTMLElement>();
	const owner = get(muteSession);
	const isCurrent = () => owner !== null && owner === get(muteSession);

	$effect(() => {
		if ($muteSession !== owner) onclose();
	});

	// botたんの投稿は「返答へのFB」が主な用途なので最初から選んでおく。相手が1人ならそれも選んでおく。
	$effect(() => {
		if (kind === 'bot' && !reason) reason = 'botResponse';
		if (reactionMode && !reactorDid && reactors.length === 1) reactorDid = reactors[0].actor.did;
	});

	/** リアクションの通報で、選べる送り手が揃っている。 */
	const reactorsReady = $derived(!reactionMode || (senders !== undefined && reactors.length > 0));
	const canSubmit = $derived(
		!busy &&
			reactorsReady &&
			Boolean(reason) &&
			(!reactionMode || Boolean(reactorDid)) &&
			comment.length <= COMMENT_MAX,
	);
	const title = $derived(
		kind === 'emoji'
			? m.reportTitleEmoji()
			: kind === 'emojiComment'
				? m.reportTitleEmojiComment()
				: kind === 'reaction'
					? m.reportTitleReaction()
					: kind === 'bot'
						? m.reportTitleBot()
						: m.reportTitlePost(),
	);

	async function loadSenders() {
		if (!post || !isCurrent()) return;
		sendersError = false;
		needsAuthorization = false;
		try {
			const result = await getReactionSenders(post.uri);
			if (isCurrent()) senders = result.senders;
		} catch (cause) {
			if (!isCurrent()) return;
			if (isAuthorizationError(cause)) needsAuthorization = true;
			else sendersError = true;
		}
	}

	onMount(() => {
		if (reactionMode) void loadSenders();
		const previousFocus = document.activeElement;
		dialog?.focus({ preventScroll: true });
		return () => {
			if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
				previousFocus.focus({ preventScroll: true });
		};
	});

	async function submit() {
		if (!canSubmit || !reason || !isCurrent()) return;
		const target = hideForMe && canHideForMe ? muteTarget() : undefined;
		busy = true;
		error = '';
		needsAuthorization = false;
		try {
			const subject = emoji
				? { emoji: emoji.uri }
				: emojiComment
					? { emojiComment: emojiComment.uri }
					: { uri: post!.uri, ...(reactionMode && reactorDid ? { reactor: reactorDid } : {}) };
			await createReport({
				subject,
				reason,
				...(comment.trim() ? { comment: comment.trim() } : {}),
			});
			if (!isCurrent()) return;
			sent = true;
			// MOD-06: 届いたあとに、対象をミュートとして保存する（保存先はミュートに従う）。
			if (target) {
				await mutes.muteContent(target.type, target.subject).catch(() => {
					if (isCurrent()) muteFailed = true;
				});
			}
		} catch (cause) {
			if (!isCurrent()) return;
			if (isAuthorizationError(cause)) needsAuthorization = true;
			else if (cause instanceof ApiRequestError && cause.status === 429)
				error = m.reportRateLimited();
			else error = m.reportFailed();
		} finally {
			if (isCurrent()) busy = false;
		}
	}

	async function reauthorize() {
		if (!owner || !isCurrent() || busy) return;
		busy = true;
		setOAuthReturnTo(`${page.url.pathname}${page.url.search}`);
		try {
			const optIns = await grantedOptIns();
			if (isCurrent()) await signIn(owner.did, { ...optIns, refreshPermissions: true });
		} catch (cause) {
			if (isCurrent()) error = reauthFailure(cause);
		} finally {
			if (isCurrent()) busy = false;
		}
	}

	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && !busy) onclose();
	}
	function backdropClick(event: MouseEvent) {
		if (event.target === event.currentTarget && !busy) onclose();
	}
</script>

<svelte:window onkeydown={keydown} />
<div class="report-backdrop" role="presentation" onclick={backdropClick}>
	<div
		class="report-dialog"
		role="dialog"
		aria-modal="true"
		aria-labelledby="report-title"
		tabindex="-1"
		bind:this={dialog}
	>
		{#if sent}
			<h2 id="report-title">{m.reportDoneTitle()}</h2>
			<p class="note">{m.reportDoneBody()}</p>
			{#if muteFailed}<p class="error" role="alert">{m.reportMuteFailed()}</p>{/if}
			<div class="actions">
				<Button variant="primary" type="button" onclick={onclose}>{m.close()}</Button>
			</div>
		{:else}
			<header>
				<h2 id="report-title">{title}</h2>
				<p class="note">{m.reportPrivacyNote()}</p>
			</header>
			{#if reactionMode}
				{#if sendersError}
					<p class="error" role="alert">{m.reportReactorsFailed()}</p>
				{:else if senders === undefined}
					{#if !needsAuthorization}<p class="note">{m.reportReactorsLoading()}</p>{/if}
				{:else if !reactors.length}
					<p class="note">{m.reportReactorsEmpty()}</p>
				{:else}
					<fieldset>
						<legend>{m.reportReactorLabel()}</legend>
						{#each reactors as entry (entry.actor.did)}
							<label class="option">
								<input
									type="radio"
									name="report-reactor"
									value={entry.actor.did}
									bind:group={reactorDid}
								/>
								<Avatar actor={entry.actor} size="small" />
								<span class="option-text">
									<span class="option-name">{entry.actor.displayName || entry.actor.handle}</span>
									<span class="option-meta">{entry.emojis.join(' ')}</span>
								</span>
							</label>
						{/each}
					</fieldset>
				{/if}
			{/if}
			{#if reactorsReady}
				<fieldset>
					<legend>{m.reportReasonLabel()}</legend>
					{#each reasonOptions as option (option.id)}
						<label class="option">
							<input type="radio" name="report-reason" value={option.id} bind:group={reason} />
							<span class="option-name">{option.label()}</span>
						</label>
					{/each}
				</fieldset>
				{#if canHideForMe}<label class="hide-for-me">
						<input type="checkbox" bind:checked={hideForMe} />
						<span class="option-text">
							<span class="option-name"
								>{kind === 'emoji'
									? m.emojiMenuMute()
									: kind === 'reaction'
										? m.reportMuteReaction()
										: m.reportMutePost()}</span
							>
							<span class="option-meta"
								>{kind === 'emoji' ? m.reportMuteEmojiNote() : m.reportHideForMeNote()}</span
							>
						</span>
					</label>{/if}
				<label class="comment">
					<span class="legend">{m.reportCommentLabel()}</span>
					<textarea
						bind:value={comment}
						rows="3"
						maxlength={COMMENT_MAX}
						placeholder={m.reportCommentPlaceholder()}
					></textarea>
				</label>
			{/if}
			{#if needsAuthorization}
				<p class="error" role="alert">{m.reportAuthorizationNeeded()}</p>
			{:else if error}
				<p class="error" role="alert">{errorTextMessage(error)}</p>
				<ServiceStatusLink failure={error} />
			{/if}
			<div class="actions">
				<Button variant="secondary" type="button" disabled={busy} onclick={onclose}
					>{m.cancel()}</Button
				>
				{#if needsAuthorization}
					<Button variant="primary" type="button" disabled={busy} onclick={reauthorize}
						>{m.zenkatsuReauthorize()}</Button
					>
				{:else if reactorsReady}
					<Button variant="primary" type="button" disabled={!canSubmit} onclick={submit}
						>{busy ? m.reportSending() : m.reportSubmit()}</Button
					>
				{/if}
			</div>
		{/if}
	</div>
</div>

<style>
	.report-backdrop {
		position: fixed;
		inset: 0;
		/* 絵文字パレット（141）から開くこともあるので、その上に出す。 */
		z-index: 160;
		display: grid;
		place-items: center;
		padding: 16px;
		background: var(--scrim);
	}
	.report-dialog {
		display: grid;
		gap: 16px;
		inline-size: min(100%, 420px);
		max-block-size: calc(100dvh - 32px);
		overflow-y: auto;
		padding: 20px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		box-shadow: var(--shadow-pop);
	}
	.report-dialog:focus {
		outline: none;
	}
	header {
		display: grid;
		gap: 4px;
	}
	h2 {
		margin: 0;
		font-size: 1.05rem;
	}
	.note {
		margin: 0;
		color: var(--text-faint);
		font-size: 0.82rem;
		line-height: 1.6;
	}
	fieldset {
		display: grid;
		gap: 4px;
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend,
	.legend {
		margin-block-end: 4px;
		padding: 0;
		color: var(--text-sub);
		font-size: 0.82rem;
		font-weight: 700;
	}
	.option {
		display: flex;
		align-items: center;
		gap: 10px;
		min-block-size: 44px;
		padding: 4px 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
		cursor: pointer;
		transition:
			background-color 0.14s ease,
			border-color 0.14s ease;
	}
	.option:hover {
		background: var(--bg);
	}
	.option:has(input:checked) {
		border-color: var(--accent-strong);
		background: var(--bg);
	}
	.option input {
		flex: 0 0 auto;
		margin: 0;
		accent-color: var(--accent-strong);
	}
	.option-text {
		display: grid;
		min-inline-size: 0;
	}
	.option-name {
		overflow-wrap: anywhere;
		font-size: 0.9rem;
	}
	.option-meta {
		color: var(--text-faint);
		font-size: 0.8rem;
	}
	.comment {
		display: grid;
	}
	.hide-for-me {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		cursor: pointer;
	}
	.hide-for-me input {
		flex: 0 0 auto;
		margin: 4px 0 0;
		accent-color: var(--accent-strong);
	}
	textarea {
		inline-size: 100%;
		min-block-size: 80px;
		padding: 8px 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: 0.9rem;
		resize: vertical;
	}
	textarea:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
	}
	.error {
		margin: 0;
		color: var(--danger);
		font-size: 0.85rem;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
	@media (prefers-reduced-motion: reduce) {
		.option {
			transition: none;
		}
	}
</style>
