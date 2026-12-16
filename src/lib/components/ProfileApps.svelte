<script lang="ts">
	import { getProfileApps } from '$lib/api/appview';
	import type { ProfileAppView, ProfileDetail } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import ProfileAppWidget from './ProfileAppWidget.svelte';

	/** プロフィールの「使っているアプリ」（PROFILE-13・PROFILE-19）。 */
	let { profile }: { profile: ProfileDetail } = $props();

	const INITIAL_COUNT = 4;

	let used = $derived(profile.apps ?? []);
	// プロフィールを取り直すたびに配列が変わるので、読み直しの判断は文字列で比べる。
	let key = $derived(used.length ? `${profile.did} ${used.map(({ id }) => id).join()}` : '');
	let loaded = $state<{ key: string; apps?: ProfileAppView[] }>();

	$effect(() => {
		const target = key;
		if (!target) return;
		let stale = false;
		getProfileApps(target.split(' ')[0])
			.then(({ apps }) => {
				if (!stale) loaded = { key: target, apps };
			})
			.catch(() => {
				if (!stale) loaded = { key: target };
			});
		return () => {
			stale = true;
		};
	});

	let rows = $derived<ProfileAppView[]>(key && loaded?.key === key ? (loaded.apps ?? used) : []);
	let expandedDid = $state('');
	let expanded = $derived(expandedDid === profile.did);
	let visible = $derived(expanded ? rows : rows.slice(0, INITIAL_COUNT));
	let isOwner = $derived($session?.did === profile.did);
</script>

{#if rows.length}
	<section class="profile-apps" aria-labelledby="profile-apps-heading">
		<div class="head">
			<h2 id="profile-apps-heading">{m.profileAppsHeading()}</h2>
			{#if isOwner}<a class="manage" href="/settings/profile#apps">{m.profileAppsManage()}</a>{/if}
		</div>
		<ul id="profile-apps-list">
			{#each visible as view (view.id)}
				<ProfileAppWidget {view} ownerAvatar={profile.avatar} />
			{/each}
		</ul>
		{#if rows.length > INITIAL_COUNT}
			<button
				type="button"
				class="toggle"
				aria-expanded={expanded}
				aria-controls="profile-apps-list"
				onclick={() => (expandedDid = expanded ? '' : profile.did)}
				>{expanded ? m.profileAppsShowLess() : m.profileAppsShowAll()}</button
			>
		{/if}
	</section>
{/if}

<style>
	.profile-apps {
		margin-block-start: 16px;
		/* grid の子なので、長い URL の幅を親へ伝えない。 */
		min-inline-size: 0;
		max-inline-size: 100%;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-block-end: 8px;
	}
	h2 {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.8rem;
		font-weight: 600;
	}
	.manage {
		color: var(--accent-strong);
		font-size: 0.8rem;
	}
	.manage:hover {
		text-decoration: underline;
	}
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.toggle {
		display: block;
		inline-size: 100%;
		min-block-size: 40px;
		margin-block-start: 12px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface-1);
		color: var(--accent-strong);
		font: inherit;
		font-size: 0.84rem;
		cursor: pointer;
		transition: background-color 150ms;
	}
	.toggle:hover {
		background: var(--bg-inset);
	}
	.manage:focus-visible,
	.toggle:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
</style>
