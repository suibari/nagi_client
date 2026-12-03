<script lang="ts">
	import { page } from '$app/state';
	import { getOmikuji } from '$lib/api/appview';
	import type { OmikujiView } from '$lib/api/types';
	import Button from '$lib/components/Button.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import OmikujiPaper from '$lib/components/seasonal/OmikujiPaper.svelte';
	import SeasonalShareActions from '$lib/components/seasonal/SeasonalShareActions.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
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
	let status = $state<'loading' | 'ready' | 'missing' | 'muted'>('loading');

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
				omikuji = result;
				status = 'ready';
			})
			.catch(() => (status = 'missing'));
	});

	const hidden = $derived(
		status === 'muted' ||
			(omikuji && omikuji.actor.did !== $session?.did && mutes.hasActor(omikuji.actor.did)),
	);
</script>

<PageHeader title={m.hatsunagiTitle()} />
<div class="page">
	{#if status === 'loading'}
		<p class="status" role="status">…</p>
	{:else if hidden}
		<p class="status">{m.hatsunagiMutedBody()}</p>
	{:else if status === 'missing' || !omikuji}
		<p class="status">{m.hatsunagiNotFound()}</p>
	{:else}
		<OmikujiPaper paper={omikuji} actor={omikuji.actor} />
		<SeasonalShareActions
			url={omikujiShareUrl(location.origin, omikuji.actor.did, omikuji.year)}
			text={m.hatsunagiShareText({ title: omikuji.title })}
			mode="sheet"
		/>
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
	.status {
		margin: 2rem 0;
		color: var(--text-muted);
	}
</style>
