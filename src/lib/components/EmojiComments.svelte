<script lang="ts">
	import { goto } from '$app/navigation';
	import { getEmojiComments } from '$lib/api/appview';
	import type { EmojiCommentsView, EmojiCommentView } from '$lib/api/types';
	import { buildCommentEntries } from '$lib/emoji/comments';
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import { NAGI_SERVER } from '$lib/errors/failure-server';
	import { m } from '$lib/i18n/i18n.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { session, setOAuthReturnTo } from '$lib/oauth/session.svelte';
	import { untrack } from 'svelte';
	import Button from './Button.svelte';
	import EmojiCommentForm from './EmojiCommentForm.svelte';
	import EmojiCommentItem from './EmojiCommentItem.svelte';
	import EmojiExplanationUpdate from './EmojiExplanationUpdate.svelte';
	import ReportDialog from './ReportDialog.svelte';
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import Spinner from './Spinner.svelte';

	/**
	 * えもじずかんの絵文字の詳細（EMOJI-16）に置くコメント欄（EMOJI-18〜20）。絵文字が替わったら読み直す。
	 */
	let {
		emojiUri,
		hasExplanation,
		loginReturnTo,
	}: {
		/** コメントする絵文字（blue.moji.collection.item）の URI。 */
		emojiUri: string;
		/** その絵文字に今公開している解説があるか。無ければ何も出さず、問い合わせもしない。 */
		hasExplanation: boolean;
		/** 未ログインでログインへ進んだ後の戻り先。省くと今のページ。 */
		loginReturnTo?: string;
	} = $props();

	let pages = $state<EmojiCommentsView[]>([]);
	let cursor = $state<string>();
	let loading = $state(false);
	let loadingMore = $state(false);
	let error = $state<ErrorText>('');
	let moreError = $state<ErrorText>('');
	let pending = $state<EmojiCommentView[]>([]);
	let removed = $state(new Set<string>());
	let reportTarget = $state<EmojiCommentView>();
	let request = 0;

	const entries = $derived(
		buildCommentEntries(
			pages,
			pending,
			(comment) => removed.has(comment.uri) || mutes.hasActor(comment.author.did),
		),
	);

	async function load() {
		const id = ++request;
		const uri = emojiUri;
		loading = true;
		error = '';
		moreError = '';
		try {
			const page = await getEmojiComments(uri);
			if (id !== request) return;
			pages = [page];
			cursor = page.cursor;
		} catch (cause) {
			if (id !== request) return;
			error = describeFailure(cause, m.emojiCommentsLoadLead(), { server: NAGI_SERVER });
		} finally {
			if (id === request) loading = false;
		}
	}

	async function loadMore() {
		if (!cursor || loadingMore) return;
		const id = request;
		loadingMore = true;
		moreError = '';
		try {
			const page = await getEmojiComments(emojiUri, cursor);
			if (id !== request) return;
			pages = [...pages, page];
			cursor = page.cursor;
		} catch (cause) {
			if (id !== request) return;
			moreError = describeFailure(cause, m.emojiCommentsLoadLead(), { server: NAGI_SERVER });
		} finally {
			if (id === request) loadingMore = false;
		}
	}

	// セッションのストアは同じ人のまま差し替わることがあるので、人が替わったときだけ読み直す。
	const viewerDid = $derived($session?.did);

	// 絵文字が替わった（似た絵文字への切り替え）・ログインの状態が替わったら、前の分を捨てて読み直す。
	$effect(() => {
		void emojiUri;
		void viewerDid;
		if (!hasExplanation) {
			request++;
			return;
		}
		untrack(() => {
			pages = [];
			cursor = undefined;
			pending = [];
			removed = new Set();
			reportTarget = undefined;
			void load();
		});
	});

	function removedComment(uri: string) {
		removed = new Set([...removed, uri]);
		pending = pending.filter((comment) => comment.uri !== uri);
	}

	function goLogin() {
		setOAuthReturnTo(loginReturnTo ?? `${location.pathname}${location.search}${location.hash}`);
		void goto('/login');
	}
</script>

{#if hasExplanation}
	<section
		class="emoji-comments"
		aria-labelledby="emoji-comments-title"
		data-testid="emoji-comments"
	>
		<h3 id="emoji-comments-title" class="emoji-guide-heading">{m.emojiCommentsTitle()}</h3>
		{#if loading && !pages.length}
			<div class="state"><Spinner /></div>
		{:else if error}
			<div class="state failed">
				<p role="alert">{errorTextMessage(error)}</p>
				<ServiceStatusLink failure={error} />
				<Button variant="secondary" size="sm" type="button" onclick={load}>{m.retry()}</Button>
			</div>
		{/if}
		{#if entries.length}
			<ol class="comment-list">
				{#each entries as entry (entry.kind === 'comment' ? entry.comment.uri : `update:${entry.update.updatedAt}:${entry.update.replaced[0].cid}`)}
					{#if entry.kind === 'comment'}
						<EmojiCommentItem
							comment={entry.comment}
							pending={entry.pending}
							onremoved={removedComment}
							onreport={(comment) => (reportTarget = comment)}
						/>
					{:else}
						<EmojiExplanationUpdate {emojiUri} update={entry.update} />
					{/if}
				{/each}
			</ol>
		{/if}
		{#if cursor && !error}
			<div class="comments-more">
				<Button
					variant="secondary"
					size="sm"
					type="button"
					disabled={loadingMore}
					onclick={loadMore}>{m.emojiCommentsMore()}</Button
				>
				{#if moreError}<p class="more-error" role="alert">{errorTextMessage(moreError)}</p>
					<ServiceStatusLink failure={moreError} />{/if}
			</div>
		{/if}
		{#if $session}
			<EmojiCommentForm {emojiUri} onposted={(comment) => (pending = [...pending, comment])} />
		{:else}
			<div class="login-guide">
				<p>{m.emojiCommentLoginNote()}</p>
				<Button variant="secondary" size="sm" type="button" onclick={goLogin}>{m.login()}</Button>
			</div>
		{/if}
	</section>
{/if}

{#if reportTarget}
	<ReportDialog emojiComment={reportTarget} onclose={() => (reportTarget = undefined)} />
{/if}

<style>
	.emoji-comments {
		display: grid;
		gap: 0.6rem;
	}
	.state {
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		padding-block: 0.6rem;
	}
	.state p {
		margin: 0;
		color: var(--text-sub);
		font-size: 0.85rem;
		text-align: center;
	}
	.comment-list {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--line);
	}
	.comments-more {
		display: grid;
		justify-items: center;
		gap: 0.4rem;
	}
	.more-error {
		margin: 0;
		color: var(--danger);
		font-size: 0.78rem;
	}
	.login-guide {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.65rem 0.8rem;
		border-radius: var(--r-md);
		background: var(--bg);
	}
	.login-guide p {
		margin: 0;
		color: var(--text-sub);
		font-size: 0.85rem;
	}
</style>
