<script lang="ts">
	import { onMount } from 'svelte';
	import type { ActorView, OmikujiPaperView } from '$lib/api/types';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { omikujiShareUrl } from '$lib/seasonal/omikuji';
	import Icon from '../shell/Icon.svelte';
	import Spinner from '../Spinner.svelte';
	import OmikujiPaper from './OmikujiPaper.svelte';
	import ShareActions from '../share/ShareActions.svelte';

	/**
	 * 結ばれたおみくじを開く（SEASON-11/12）。ミュートした相手（SEASON-11）と、
	 * 結んだ人のアカウントが使えないとき（SEASON-17）は中身を出さない。シェアは本人だけ（SEASON-14）。
	 */
	let {
		paper,
		actor,
		muted = false,
		unavailable = false,
		viewerDid,
		onclose,
	}: {
		paper?: OmikujiPaperView;
		actor?: ActorView;
		muted?: boolean;
		unavailable?: boolean;
		/** 閲覧者。渡さなければログイン中のアカウント。 */
		viewerDid?: string;
		onclose: () => void;
	} = $props();
	let closeButton = $state<HTMLElement>();
	const mine = $derived(Boolean(actor) && actor?.did === (viewerDid ?? $session?.did));
	const url = $derived(
		mine && actor && paper && typeof location !== 'undefined'
			? omikujiShareUrl(location.origin, actor.did, paper.year, i18n.locale)
			: '',
	);

	onMount(() => closeButton?.focus());
	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape') onclose();
	}
	function backdropClick(event: MouseEvent) {
		if (event.target === event.currentTarget) onclose();
	}
</script>

<svelte:window onkeydown={keydown} />
<div class="backdrop" role="presentation" onclick={backdropClick}>
	<div class="dialog" role="dialog" aria-modal="true" aria-label={m.hatsunagiTitle()}>
		<button
			bind:this={closeButton}
			type="button"
			class="close"
			aria-label={m.close()}
			onclick={onclose}
		>
			<Icon name="close" size={20} />
		</button>
		{#if muted}
			<p class="muted">{m.hatsunagiMutedBody()}</p>
		{:else if unavailable}
			<p class="muted">{m.hatsunagiUnavailableBody()}</p>
		{:else if paper}
			<OmikujiPaper {paper} {actor} />
			{#if url}
				<ShareActions
					{url}
					kind="omikuji"
					text={m.hatsunagiShareText({ title: paper.title })}
					onshared={onclose}
				/>
			{/if}
		{:else}
			<div class="loading"><Spinner /></div>
		{/if}
	</div>
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		display: grid;
		place-items: center;
		padding: 16px;
		background: rgba(30, 22, 14, 0.55);
		overflow-y: auto;
	}
	.dialog {
		position: relative;
		display: grid;
		gap: 1rem;
		justify-items: center;
		inline-size: min(100%, 420px);
		padding: 2.6rem 1rem 1.2rem;
		border-radius: var(--radius-l, 16px);
		background: var(--hatsunagi-sky);
		box-shadow: var(--shadow-pop);
	}
	.close {
		position: absolute;
		top: 0.5rem;
		right: 0.5rem;
		padding: 0.4rem;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--hatsunagi-ink);
	}
	/* 紙が届いたときに大きく動かないよう、紙に近い高さを取っておく。取得を待つのはほかの人の紙だけ。 */
	.loading {
		display: grid;
		place-items: center;
		min-block-size: 41rem;
	}
	.muted {
		margin: 1rem 0;
		color: var(--hatsunagi-ink);
	}
</style>
