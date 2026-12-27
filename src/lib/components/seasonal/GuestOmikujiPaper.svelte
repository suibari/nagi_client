<script lang="ts">
	import { onDestroy } from 'svelte';
	import { page } from '$app/state';
	import Button from '$lib/components/Button.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import ShareActions from '$lib/components/share/ShareActions.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { setOAuthReturnTo } from '$lib/oauth/session.svelte';
	import type { GuestOmikuji } from '$lib/seasonal/guest-omikuji.svelte';
	import { omikujiLocale } from '$lib/seasonal/omikuji';
	import { omikujiImageFileName, renderOmikujiImage } from '$lib/seasonal/omikuji-image';
	import { nagiPageUrl, trackShareClick, withShareLang } from '$lib/share/share';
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
	const url = $derived(withShareLang(nagiPageUrl('/hatsunagi'), i18n.locale));
	let now = $state(Date.now());
	let saving = $state(false);
	let imageFailed = $state(false);
	const canRetry = $derived(now >= guest.retryAt);

	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		clearTimeout(timer);
		now = Date.now();
		const rest = guest.retryAt - Date.now();
		if (rest > 0) timer = setTimeout(() => (now = Date.now()), rest + 50);
	});
	onDestroy(() => clearTimeout(timer));

	async function saveImage() {
		if (!paper || saving) return;
		trackShareClick('save_image', 'omikuji', page.route.id);
		saving = true;
		imageFailed = false;
		try {
			const blob = await renderOmikujiImage(paper, omikujiLocale(), {
				fortune: m.hatsunagiFortune(),
				closing: m.hatsunagiClosingTitle(),
				event: m.hatsunagiTitle(),
			});
			const href = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = href;
			link.download = omikujiImageFileName(paper.year);
			link.click();
			// すぐに取り消すと、Safari でダウンロードが始まらないことがある。
			setTimeout(() => URL.revokeObjectURL(href), 60_000);
		} catch {
			imageFailed = true;
		} finally {
			saving = false;
		}
	}
</script>

{#if paper}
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
	<div class="share">
		<ShareActions {url} kind="omikuji" text={m.hatsunagiShareText({ title: paper.title })} />
		<Button
			variant="ghost"
			disabled={saving || paper.commentStatus === 'writing'}
			onclick={() => void saveImage()}
		>
			<Icon name="download" size={18} />{m.hatsunagiSaveImage()}
		</Button>
	</div>
	{#if imageFailed}<p class="error" role="alert">{m.hatsunagiImageFailed()}</p>{/if}
	{#if guest.saved}<p class="stored">{m.hatsunagiGuestSaved()}</p>{/if}
	{#if canTie}
		<aside class="join">
			<p class="join-title">{m.hatsunagiGuestJoinTitle()}</p>
			<p class="join-body">{m.hatsunagiGuestJoinBody()}</p>
			<Button variant="primary" href="/login" onclick={() => setOAuthReturnTo('/hatsunagi')}
				>{m.loginOrStart()}</Button
			>
		</aside>
	{/if}
{/if}

<style>
	p {
		margin: 0;
	}
	.note,
	.join {
		display: grid;
		gap: 0.6rem;
		justify-items: center;
		font-size: 0.9rem;
	}
	.share {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.5rem;
	}
	.share :global(.share-actions) {
		justify-content: center;
	}
	.stored {
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.join {
		inline-size: min(100%, 480px);
		padding: 1rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-s);
		background: var(--surface-soft);
	}
	.join-title {
		color: var(--text-strong);
		font-weight: 700;
	}
	.join-body {
		color: var(--text-muted);
		line-height: 1.7;
	}
	.error {
		color: var(--danger);
		font-size: 0.85rem;
	}
</style>
