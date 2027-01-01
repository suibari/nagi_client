<script lang="ts">
	import { onDestroy } from 'svelte';
	import Button from '$lib/components/Button.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { setOAuthReturnTo } from '$lib/oauth/session.svelte';
	import type { GuestOmikuji } from '$lib/seasonal/guest-omikuji.svelte';
	import OmikujiEventShare from './OmikujiEventShare.svelte';
	import OmikujiPaper from './OmikujiPaper.svelte';

	/** ゲストが引いた紙と、解説待ち・シェア・ログインの案内（SEASON-29）。 */
	let {
		guest,
		unfold = false,
		canTie = false,
	}: {
		guest: GuestOmikuji;
		unfold?: boolean;
		/** いまログインすれば、引いて結べる期間か。 */
		canTie?: boolean;
	} = $props();

	const paper = $derived(guest.shown);
	let now = $state(Date.now());
	const canRetry = $derived(now >= guest.retryAt);

	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		clearTimeout(timer);
		now = Date.now();
		const rest = guest.retryAt - Date.now();
		if (rest > 0) timer = setTimeout(() => (now = Date.now()), rest + 50);
	});
	onDestroy(() => clearTimeout(timer));
</script>

{#if paper}
	<div class="guest">
		<OmikujiPaper {paper} {unfold} />
		{#if paper.commentStatus === 'failed'}
			<div class="note" role="status">
				{#if guest.closed}
					<p>{m.hatsunagiGuestCommentClosed()}</p>
				{:else}
					<p>
						{guest.paper?.commentStatus === 'failed'
							? m.hatsunagiGuestCommentFailed()
							: m.hatsunagiGuestCommentSlow()}
					</p>
					<Button
						variant="secondary"
						size="sm"
						disabled={!canRetry}
						onclick={() => guest.waitForComment(true)}>{m.hatsunagiGuestCommentRetry()}</Button
					>
				{/if}
			</div>
		{/if}
		<OmikujiEventShare {paper}>
			{#if guest.saved}<p class="stored">{m.hatsunagiGuestSaved()}</p>{/if}
		</OmikujiEventShare>
		{#if canTie}
			<aside class="join">
				<p class="join-title">{m.hatsunagiGuestJoinTitle()}</p>
				<p class="join-body">{m.hatsunagiGuestJoinBody()}</p>
				<Button block href="/login" onclick={() => setOAuthReturnTo('/hatsunagi')}
					>{m.loginOrStart()}</Button
				>
			</aside>
		{/if}
	</div>
{/if}

<style>
	p {
		margin: 0;
	}
	/* 紙と同じ幅の列に、下の操作と案内の両端をそろえる。 */
	.guest {
		display: grid;
		gap: 1.5rem;
		inline-size: min(100%, 400px);
		padding-block-end: 0.5rem;
	}
	.note {
		display: grid;
		gap: 0.5rem;
		justify-items: center;
		font-size: 0.9rem;
	}
	.stored {
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.join {
		display: grid;
		gap: 0.5rem;
		padding: 1rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-s);
		background: var(--surface-soft);
		font-size: 0.9rem;
		text-align: start;
	}
	.join-title {
		color: var(--text-strong);
		font-weight: 700;
	}
	.join-body {
		margin-block-end: 0.5rem;
		color: var(--text-muted);
		line-height: 1.7;
	}
</style>
