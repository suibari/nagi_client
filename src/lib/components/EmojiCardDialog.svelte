<script lang="ts">
	import { onMount, tick, type Snippet } from 'svelte';
	import { getEmojiCard } from '$lib/api/appview';
	import type { EmojiCardView, EmojiGuideItem, EmojiView } from '$lib/api/types';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import AvatarLink from '$lib/components/AvatarLink.svelte';
	import BluemojiMedia from '$lib/components/BluemojiMedia.svelte';
	import Button from '$lib/components/Button.svelte';
	import EmojiExplanationReportDialog from '$lib/components/EmojiExplanationReportDialog.svelte';
	import ServiceStatusLink from '$lib/components/ServiceStatusLink.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { cardDetail, rememberCardExplanations } from '$lib/emoji/emojiCard';
	import { explanationText, type EmojiExplanation } from '$lib/emoji/explanations';
	import { isFavorite } from '$lib/emoji/favorites';
	import { hiddenReactionEmoji } from '$lib/emoji/hiddenEmoji';
	import type { ReactionChoice } from '$lib/emoji/reactionUsage';
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import { NAGI_SERVER } from '$lib/errors/failure-server';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { session } from '$lib/oauth/session.svelte';

	/** えもじずかんの詳細（EMOJI-16・EMOJI-17）。開いた絵文字の分だけを1回引く（API-40）。 */
	let {
		item,
		fromPost = false,
		fallback,
		favorites,
		message = '',
		ontogglefavorite,
		onlogin,
		onclose,
		comments,
	}: {
		item: EmojiGuideItem;
		/** 本文・リアクションから開いた（開いた絵文字の解説を持っていない）。 */
		fromPost?: boolean;
		/** 開いた絵文字の詳細が取れないときに出す短い版の解説（本文・リアクションから開いたとき）。 */
		fallback?: EmojiExplanation | null;
		favorites: ReactionChoice[];
		/** お気に入りが満杯のときなどの知らせ。 */
		message?: string;
		ontogglefavorite: (emoji: EmojiView) => void;
		onlogin: () => void;
		onclose: () => void;
		/** コメント欄の置き場所（EMOJI-18）。表示中の絵文字と、今の解説があるかを受け取る。 */
		comments?: Snippet<[EmojiGuideItem]>;
	} = $props();

	// 似た絵文字で切り替えるまでは、開いたカードの絵文字を出す。
	// svelte-ignore state_referenced_locally
	let current = $state<EmojiGuideItem>(item);
	let detail = $state<Partial<EmojiCardView>>();
	let error = $state<ErrorText>('');
	let attempt = $state(0);
	let reportTarget = $state<EmojiView>();
	let dialog: HTMLDialogElement;
	let content = $state<HTMLDivElement>();
	let unmounting = false;

	const name = $derived(`:${displayEmojiName(current.emoji.name)}:`);
	const favorite = $derived(Boolean($session) && isFavorite(favorites, current.emoji));
	// ミュートの一覧が後から届いても、その時点で除く。
	const shown = $derived(
		detail &&
			cardDetail(detail, current.emoji.uri, {
				mutedActor: (did) => mutes.hasActor(did),
				hidden: (emoji) => hiddenReactionEmoji(emoji) || mutes.hasActor(emoji.did),
			}),
	);
	// 本文・リアクションから開いた絵文字は解説を持っていないので、詳細の応答で届いた分を使う。
	const opened = $derived(current.emoji.uri === item.emoji.uri);
	const explanation = $derived(
		current.explanation ?? (fromPost && opened ? shown?.explanation : undefined),
	);
	const shownItem = $derived<EmojiGuideItem>({ emoji: current.emoji, explanation });
	const fallbackText = $derived(
		!explanation && error && fromPost && opened ? (fallback ?? undefined) : undefined,
	);

	$effect(() => {
		const uri = current.emoji.uri;
		attempt;
		detail = undefined;
		error = '';
		const controller = new AbortController();
		getEmojiCard(uri, controller.signal)
			.then((view) => {
				rememberCardExplanations(uri, view);
				if (controller.signal.aborted) return;
				detail = view ?? {};
			})
			.catch((cause) => {
				if (controller.signal.aborted) return;
				error = describeFailure(cause, m.emojiCardLoadLead(), { server: NAGI_SERVER });
			});
		return () => controller.abort();
	});

	onMount(() => {
		const previousFocus = document.activeElement;
		dialog.showModal();
		content?.focus({ preventScroll: true });
		return () => {
			unmounting = true;
			dialog.close();
			queueMicrotask(() => {
				if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
					previousFocus.focus({ preventScroll: true });
			});
		};
	});

	async function open(next: EmojiGuideItem) {
		current = next;
		await tick();
		// 押した似た絵文字は消えるので、詳細の頭へ戻してフォーカスを置き直す。
		content?.scrollTo({ top: 0 });
		content?.focus({ preventScroll: true });
	}

	// コメントの通報など、詳細の中で開いた報告も Esc で閉じる。そのとき同じ Esc で詳細まで閉じない。
	function nestedOpen() {
		return Boolean(reportTarget || content?.querySelector('[role="dialog"][aria-modal="true"]'));
	}

	function report() {
		if (!$session) {
			onlogin();
			return;
		}
		reportTarget = current.emoji;
	}
</script>

<dialog
	bind:this={dialog}
	class="emoji-card-dialog"
	aria-labelledby="emoji-card-title"
	onkeydown={(event) => {
		// 報告を Esc で閉じるとき、同じ Esc で詳細まで閉じない。keydown を止めれば close request が起きない。
		if (nestedOpen() && event.key === 'Escape') event.preventDefault();
	}}
	oncancel={(event) => {
		if (nestedOpen()) event.preventDefault();
	}}
	onclose={() => {
		// Chrome は cancel を止めた直後の Esc では cancel を出さずに閉じるので、閉じたこと自体で知らせる。
		if (!unmounting) onclose();
	}}
	onclick={(event) => {
		if (event.target === dialog) onclose();
	}}
>
	<div class="panel">
		<header>
			<BluemojiMedia class="title-emoji" emoji={current.emoji} loading="eager" nameTitle={false} />
			<h2 id="emoji-card-title">{name}</h2>
			<button
				type="button"
				class="emoji-guide-favorite"
				class:active={favorite}
				aria-pressed={$session ? favorite : undefined}
				aria-label={`${favorite ? m.emojiMenuRemoveFavorite() : m.emojiMenuAddFavorite()} ${name}`}
				title={favorite ? m.emojiMenuRemoveFavorite() : m.emojiMenuAddFavorite()}
				onclick={() => ontogglefavorite(current.emoji)}
			>
				<Icon name={favorite ? 'starFilled' : 'star'} size={18} />
			</button>
			<button type="button" class="close" aria-label={m.close()} onclick={onclose}>×</button>
		</header>
		<div class="content" bind:this={content} tabindex="-1">
			{#if shown?.author?.kind === 'inactive'}
				<p class="author" data-part="author">{m.emojiCardAuthorInactive()}</p>
			{:else if shown?.author?.kind === 'actor'}
				{@const actor = shown.author.actor}
				<p class="author" data-part="author">
					<span>{m.emojiCardAuthor()}</span>
					{#if actor.displayName}
						<AvatarLink {actor} size="small" showName userMenu={false} />
					{:else}
						<AvatarLink
							{actor}
							size="small"
							userMenu={false}
							ariaLabel={m.emojiCardAuthorAria({ handle: actor.handle })}
						/>
					{/if}
					<a class="handle" href="/profile/{actor.did}">@{actor.handle}</a>
				</p>
			{/if}
			{#if message}<p class="emoji-guide-message" role="status">{message}</p>{/if}
			{#if explanation || fallbackText}
				<div class="explanation" data-part="explanation">
					<p class="emoji-guide-explanation" lang={i18n.locale}>
						{explanationText((explanation?.long ?? fallbackText)!, i18n.locale)}
					</p>
					<button
						type="button"
						class="emoji-guide-report"
						aria-label={`${m.emojiExplanationReport()} ${name}`}
						onclick={report}>{m.emojiExplanationReport()}</button
					>
				</div>
			{/if}
			{#if error}
				<div class="emoji-guide-error" data-part="failure">
					<p role="alert">{errorTextMessage(error)}</p>
					<ServiceStatusLink failure={error} />
					<Button onclick={() => attempt++}>{m.retry()}</Button>
				</div>
			{:else if !detail}
				<div class="loading"><Spinner /></div>
			{:else if shown?.similar.length}
				<section class="similar" aria-labelledby="emoji-card-similar" data-part="similar">
					<h3 id="emoji-card-similar" class="emoji-guide-heading">{m.emojiCardSimilarTitle()}</h3>
					<ul>
						{#each shown.similar as similar (similar.emoji.uri)}
							{@const similarName = `:${displayEmojiName(similar.emoji.name)}:`}
							<li>
								<button
									type="button"
									aria-label={m.emojiCardSimilarAria({ name: similarName })}
									onclick={() => void open(similar)}
								>
									<BluemojiMedia emoji={similar.emoji} nameTitle={false} />
									<span class="similar-name">{similarName}</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if comments}
				<div class="comments" data-part="comments">{@render comments(shownItem)}</div>
			{/if}
		</div>
	</div>
	{#if reportTarget}
		<EmojiExplanationReportDialog emoji={reportTarget} onclose={() => (reportTarget = undefined)} />
	{/if}
</dialog>

<style>
	dialog {
		width: min(480px, calc(100vw - 32px));
		max-width: none;
		max-height: calc(100dvh - 32px);
		margin: auto;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: 20px;
		background: var(--bg-raised);
		color: var(--text);
		box-shadow: var(--shadow-pop);
		overscroll-behavior: contain;
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	.panel {
		display: flex;
		flex-direction: column;
		max-height: calc(100dvh - 34px);
	}
	header {
		display: grid;
		grid-template-columns: 48px minmax(0, 1fr) auto auto;
		align-items: center;
		gap: 12px;
		padding: 12px 12px 12px 20px;
		border-bottom: 1px solid var(--line);
	}
	header :global(.title-emoji) {
		width: 48px;
		height: 48px;
	}
	h2 {
		margin: 0;
		overflow-wrap: anywhere;
		color: var(--text-strong);
		font-size: 1.05rem;
		line-height: 1.4;
	}
	.emoji-guide-favorite {
		margin-right: 0;
	}
	.close {
		width: 44px;
		height: 44px;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--text-faint);
		font-size: 1.5rem;
		cursor: pointer;
	}
	.close:hover {
		background: var(--bg-hover);
	}
	.close:focus-visible {
		outline: 3px solid var(--accent-strong);
		outline-offset: 2px;
	}
	.content {
		display: grid;
		gap: 16px;
		overflow: auto;
		min-height: 0;
		padding: 16px 20px 20px;
		overscroll-behavior: contain;
	}
	.content:focus {
		outline: none;
	}
	.author {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		margin: 0;
		color: var(--text-muted);
		font-size: 14px;
	}
	.author :global(.avatar-link) {
		color: var(--text-strong);
	}
	.handle {
		color: var(--text-muted);
		overflow-wrap: anywhere;
		text-decoration: none;
	}
	.handle:hover {
		text-decoration: underline;
	}
	.explanation {
		display: grid;
		gap: 8px;
	}
	.explanation .emoji-guide-explanation {
		margin: 0;
		padding: 10px 12px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-m);
		background: var(--bg-inset);
		color: var(--text);
		font-size: 14px;
		line-height: 1.6;
		overflow-wrap: anywhere;
	}
	.explanation .emoji-guide-report {
		margin: 0;
	}
	.loading {
		display: flex;
		justify-content: center;
	}
	.similar {
		display: grid;
		gap: 8px;
	}
	.similar ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.similar button {
		display: grid;
		justify-items: center;
		gap: 4px;
		width: 100%;
		min-height: 44px;
		padding: 8px 4px;
		border: 0;
		border-radius: var(--radius-m);
		background: var(--bg-inset);
		color: var(--text);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.similar button:hover {
		background: var(--bg-hover);
	}
	.similar button:focus-visible {
		outline: 2px solid var(--accent-strong);
		outline-offset: 2px;
	}
	.similar button :global(.bluemoji-media) {
		width: 40px;
		height: 40px;
	}
	.similar-name {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
