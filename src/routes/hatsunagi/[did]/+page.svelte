<script lang="ts">
	import { page } from '$app/state';
	import { getOmikuji } from '$lib/api/appview';
	import type { OmikujiView } from '$lib/api/types';
	import Button from '$lib/components/Button.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import OmikujiPaper from '$lib/components/seasonal/OmikujiPaper.svelte';
	import ShareActions from '$lib/components/share/ShareActions.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import { omikujiShareUrl } from '$lib/seasonal/omikuji';

	/** シェアされたおみくじ1枚（SEASON-12）。控えを消したものは見つからない扱い。 */
	const did = $derived(page.params.did ?? '');
	const year = $derived.by(() => {
		const value = Number(page.url.searchParams.get('year'));
		return Number.isInteger(value) && value > 0 ? value : undefined;
	});
	let omikuji = $state<OmikujiView>();
	let status = $state<'loading' | 'ready' | 'missing' | 'muted' | 'unavailable'>('loading');

	$effect(() => {
		if (!$oauthReady) return;
		const target = did;
		status = 'loading';
		getOmikuji(did, year)
			.then((result) => {
				if (target !== did) return;
				if ('muted' in result) {
					status = 'muted';
					return;
				}
				if ('unavailable' in result) {
					status = 'unavailable';
					return;
				}
				omikuji = result;
				status = 'ready';
			})
			.catch(() => (status = 'missing'));
	});

	const mine = $derived(did === $session?.did);
	const hidden = $derived(
		status === 'muted' ||
			(omikuji && omikuji.actor.did !== $session?.did && mutes.hasActor(omikuji.actor.did)),
	);
</script>

<PageHeader title={m.hatsunagiTitle()} />
<div class="page">
	<p class="lead">{m.hatsunagiIntroShort()}</p>
	{#if status === 'loading'}
		<div class="loading" class:mine><Spinner /></div>
	{:else if hidden}
		<p class="status">{m.hatsunagiMutedBody()}</p>
	{:else if status === 'unavailable'}
		<p class="status">{m.hatsunagiUnavailableBody()}</p>
	{:else if status === 'missing' || !omikuji}
		<p class="status">{m.hatsunagiNotFound()}</p>
	{:else}
		<OmikujiPaper paper={omikuji} actor={omikuji.actor} />
		{#if mine}
			<ShareActions
				kind="omikuji"
				url={omikujiShareUrl(location.origin, omikuji.actor.did, omikuji.year, i18n.locale)}
				text={m.hatsunagiShareText({ title: omikuji.title })}
			/>
		{/if}
	{/if}
	<Button variant="ghost" href="/hatsunagi">{m.hatsunagiOpenBoard()}</Button>
</div>

<style>
	.page {
		display: grid;
		gap: 1rem;
		justify-items: center;
		padding: 1rem;
		max-width: 520px;
		margin-inline: auto;
	}
	.lead {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	/* 紙が届いたときに大きく動かないよう、紙（本人には操作も）に近い高さを取っておく。 */
	.loading {
		display: grid;
		place-items: center;
		min-block-size: 41rem;
	}
	.loading.mine {
		min-block-size: 50rem;
	}
	.status {
		margin: 2rem 0;
		color: var(--text-muted);
	}
</style>
