<script lang="ts">
	import { page } from '$app/state';
	import { getWrapped } from '$lib/api/appview';
	import type { WrappedView } from '$lib/api/types';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import ShareActions from '$lib/components/share/ShareActions.svelte';
	import WrappedHeader from '$lib/components/seasonal/WrappedHeader.svelte';
	import WrappedReport from '$lib/components/seasonal/WrappedReport.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { withShareLang } from '$lib/share/share';
	import { oauthReady, session } from '$lib/oauth/session.svelte';

	/** シェアされたふりかえり（SEASON-07）。シェアしていなければ AppView が NotFound を返す。 */
	const did = $derived(page.params.did ?? '');
	const year = $derived(Number(page.params.year));
	let view = $state<WrappedView>();
	let viewSession = $state.raw<typeof $session>();
	let status = $state<'loading' | 'ready' | 'missing'>('loading');

	$effect(() => {
		if (!$oauthReady) return;
		const viewer = $session;
		let active = true;
		view = undefined;
		status = 'loading';
		getWrapped(did, Number.isInteger(year) ? year : undefined)
			.then((result) => {
				if (!active || $session !== viewer) return;
				view = result;
				viewSession = viewer;
				status = result.status === 'ready' ? 'ready' : 'missing';
			})
			.catch(() => {
				if (active && $session === viewer) status = 'missing';
			});
		return () => {
			active = false;
		};
	});

	const owner = $derived(Boolean(view && $session?.did === view.actor.did));
	const shareUrl = $derived(
		typeof location === 'undefined' ? '' : withShareLang(location.href.split('?')[0], i18n.locale),
	);
</script>

<PageHeader title={m.diaryTabWrapped()} />
<div class="page">
	{#if status === 'loading' || (status === 'ready' && viewSession !== $session)}
		<p class="status" role="status">…</p>
	{:else if status === 'missing' || !view}
		<p class="status">{m.wrappedNotFound()}</p>
	{:else}
		<WrappedHeader {view} {owner} />
		{#if owner && view.shared}
			<ShareActions
				kind="wrapped"
				url={shareUrl}
				text={m.wrappedShareText({ name: view.actor.displayName, year: view.year })}
			/>
		{/if}
		<WrappedReport {view} />
	{/if}
</div>

<style>
	.page {
		display: grid;
		gap: 1rem;
		padding: 1rem;
		max-width: 720px;
	}
	.status {
		margin: 2rem 0;
		text-align: center;
		color: var(--text-muted);
	}
</style>
