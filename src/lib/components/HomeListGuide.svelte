<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { hasOthersInHome, homeListGuide } from '$lib/private-list/guide.svelte';
	import { privateList } from '$lib/private-list/private-list.svelte';
	import Icon from './shell/Icon.svelte';

	/** ホームに自分と botたんしかいない人への案内（FEED-26）。 */
	let { botDid }: { botDid?: string } = $props();

	const did = $derived($session?.did);
	const visible = $derived(
		Boolean(did) &&
			privateList.loaded &&
			!hasOthersInHome(privateList.members, did!, botDid) &&
			!homeListGuide.dismissed(did!),
	);
</script>

{#if did && visible}
	<aside class="guide" aria-labelledby="home-list-guide-title">
		<div class="head">
			<strong id="home-list-guide-title">{m.homeListGuideTitle()}</strong>
			<button
				type="button"
				class="dismiss"
				aria-label={m.homeListGuideDismiss()}
				title={m.homeListGuideDismiss()}
				onclick={() => homeListGuide.dismiss(did)}><Icon name="close" size={16} /></button
			>
		</div>
		<p>{m.homeListGuideBody()}</p>
		<div class="actions">
			<Button variant="primary" size="sm" href="/settings/bluesky-bridge?follows=1"
				>{m.homeListGuideImport()}</Button
			>
			<Button variant="ghost" size="sm" href="/settings/home-list">{m.homeListGuideOpen()}</Button>
		</div>
	</aside>
{/if}

<style>
	.guide {
		display: grid;
		gap: 8px;
		margin: 0 0 16px;
		padding: 12px 12px 16px 20px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--surface-1);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	p {
		margin: 0;
		padding-inline-end: 8px;
		color: var(--text-sub);
		font-size: 0.88rem;
		line-height: 1.7;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-block-start: 4px;
	}
	.dismiss {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		inline-size: 40px;
		block-size: 40px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--text-faint);
		cursor: pointer;
	}
	.dismiss:hover {
		background: var(--bg);
		color: var(--text);
	}
	.dismiss:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
</style>
