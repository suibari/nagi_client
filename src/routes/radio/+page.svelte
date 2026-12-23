<script lang="ts">
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { getRadioHistory } from '$lib/api/appview';
	import type { RadioTrack } from '$lib/api/types';
	import RadioPlaylist from '$lib/radio/RadioPlaylist.svelte';
	import { radio } from '$lib/radio/radio.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session, oauthReady } from '$lib/oauth/session.svelte';
	import { featureEnabled, featureSwitchesSettledFor } from '$lib/preferences/feature-switches';

	// RADIO-05。止めているかを確かめるまでは履歴を読まない（確かめられなかったときは開く）。
	const radioEnabled = featureEnabled('radio');
	const switchesSettled = $derived(
		Boolean($session) && $featureSwitchesSettledFor === $session?.did,
	);

	let tracks = $state<RadioTrack[]>([]);
	let cursor = $state<string>();
	let unreadSlotKey = $state<string>();
	let loading = $state(false);
	let error = $state(false);
	let loadedFor = $state('');
	let requestId = 0;

	async function load(reset = false) {
		const did = $session?.did;
		if (!did || loading) return;
		const id = ++requestId;
		loading = true;
		error = false;
		try {
			const page = await getRadioHistory(reset ? undefined : cursor);
			if (id !== requestId || $session?.did !== did) return;
			tracks = reset ? page.tracks : [...tracks, ...page.tracks];
			cursor = page.cursor;
			if (reset) unreadSlotKey = page.unreadSlotKey;
			if (reset && page.tracks[0]) {
				void radio
					.markSeen(page.tracks[0].slotKey)
					.catch((cause) => console.error('Failed to mark radio as seen:', cause));
			}
		} catch (cause) {
			if (id === requestId) {
				error = true;
				console.error('Failed to fetch radio history:', cause);
			}
		} finally {
			if (id === requestId) loading = false;
		}
	}

	$effect(() => {
		if (!$oauthReady) return;
		const did = $session?.did;
		if (!did) {
			location.href = '/login';
			return;
		}
		if (!switchesSettled || !$radioEnabled || loadedFor === did) return;
		loadedFor = did;
		requestId++;
		loading = false;
		tracks = [];
		cursor = undefined;
		void load(true);
	});
</script>

<PageHeader title={m.radioTitle()} />
{#if $session && !switchesSettled}
	<Spinner />
{:else if $session && !$radioEnabled}
	<section class="radio-paused" aria-labelledby="radio-paused-title">
		<h2 id="radio-paused-title">{m.radioPausedTitle()}</h2>
		<p>{m.radioPausedBody()}</p>
		<Button variant="secondary" size="sm" href="/settings/bot-automation"
			>{m.botAutomationOpenSettings()}</Button
		>
	</section>
{:else if $session}
	<div class="radio-history">
		<p class="radio-description">{m.radioDescription()}</p>
		{#key loadedFor}
			<RadioPlaylist {tracks} {unreadSlotKey} />
		{/key}
		{#if !loading && !error && tracks.length === 0}
			<p class="state">{m.radioHistoryEmpty()}</p>
		{/if}
		{#if loading && tracks.length === 0}<Spinner />{/if}
		{#if error}
			<p class="state">{m.radioHistoryError()}</p>
			<Button variant="secondary" class="more" onclick={() => load(tracks.length === 0)}
				>{m.retry()}</Button
			>
		{:else if cursor}
			<Button variant="secondary" class="more" disabled={loading} onclick={() => load()}
				>{m.radioHistoryMore()}</Button
			>
		{/if}
	</div>
{/if}

<style>
	.radio-paused {
		display: grid;
		justify-items: start;
		gap: 0.75rem;
		margin: 1.5rem 1rem;
		padding: 1.25rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--bg-raised);
	}
	.radio-paused h2 {
		margin: 0;
		font-size: 1rem;
	}
	.radio-paused p {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.9rem;
		line-height: 1.6;
	}
	.radio-history {
		display: grid;
		gap: 20px;
		padding: 16px;
	}
	.radio-description {
		margin: 0;
		color: var(--text-muted);
		font-size: 14px;
		line-height: 1.65;
	}
	.state {
		padding: 24px 0;
		color: var(--text-muted);
		text-align: center;
	}
	:global(.btn.more) {
		justify-self: center;
	}
</style>
