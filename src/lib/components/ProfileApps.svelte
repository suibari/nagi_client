<script lang="ts">
	import { getProfileApps } from '$lib/api/appview';
	import type { ProfileAppItem, ProfileAppView, ProfileDetail } from '$lib/api/types';
	import { postHref } from '$lib/feed/post-follow.svelte';
	import { m, relativeTime } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { appImage, appLink, localText } from '$lib/profile/apps';
	import { trilinesEntryUrl } from '$lib/trilines/records';
	import Avatar from './Avatar.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * プロフィールの「使っているアプリ」（PROFILE-13）。
	 * アプリの種類（id）で描き分けない。見せ方は AppView の定義が決める（API-27）。
	 */
	let { profile }: { profile: ProfileDetail } = $props();

	const INITIAL_COUNT = 3;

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

	/** 日記だけは、未ログインの閲覧者を Nagi のスレッドへつなぐ（PROFILE-14・AUTH-06）。 */
	function contentLink({ href, diaryUri }: NonNullable<ProfileAppView['content']>) {
		if (!diaryUri) return { href: appLink(href), external: true };
		const viewer = $session?.did;
		return viewer
			? { href: trilinesEntryUrl(diaryUri, viewer), external: true }
			: { href: postHref(diaryUri), external: false };
	}
</script>

{#snippet row(item: ProfileAppItem)}
	{#if item.label}<span class="label">{localText(item.label)}</span>{/if}
	<span class="item-main">
		<span class="item-text">{localText(item.text)}</span>
		{#if item.detail}<span class="clamp two note">{localText(item.detail)}</span>{/if}
	</span>
	{#if item.note}<span class="note">{localText(item.note)}</span>{/if}
	{#if item.image}<img
			class="item-image"
			src={appImage(item.image.url)}
			alt={item.image.alt}
			loading="lazy"
		/>{/if}
{/snippet}

{#snippet details(content: NonNullable<ProfileAppView['content']>)}
	{#if content.title}
		<span class="summary">
			{#if content.avatar}<Avatar
					actor={{
						displayName: content.avatar.name,
						avatar: content.avatar.url ?? profile.avatar,
					}}
				/>{/if}
			<span class="summary-text">
				<span class="title-line">
					<strong>{localText(content.title)}</strong>
					{#if content.note}<span class="note">{localText(content.note)}</span>{/if}
				</span>
				{#if content.caption}<span class="clamp two note">{localText(content.caption)}</span>{/if}
			</span>
		</span>
	{/if}
	{#if content.lead}
		<span class="lead">
			<span class="visually-hidden">{localText(content.lead.label)}</span>
			<span class="clamp two">{localText(content.lead.text)}</span>
		</span>
	{/if}
	{#if content.body}
		<span class="body">
			<span class="visually-hidden">{localText(content.body.label)}</span>
			<span class="clamp three">{localText(content.body.text)}</span>
		</span>
	{/if}
	{#if content.items?.length}
		<ul class="items" class:grid={content.layout === 'grid'}>
			{#each content.items as item, index (index)}
				{@const href = appLink(item.href)}
				<li>
					{#if href}<a class="item" {href} target="_blank" rel="noopener">{@render row(item)}</a>
					{:else}<span class="item">{@render row(item)}</span>{/if}
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#if rows.length}
	<section class="profile-apps" aria-labelledby="profile-apps-heading">
		<div class="head">
			<h2 id="profile-apps-heading">{m.profileAppsHeading()}</h2>
			{#if isOwner}<a class="manage" href="/settings/profile#apps">{m.profileAppsManage()}</a>{/if}
		</div>
		<div class="panel">
			<ul class="apps" id="profile-apps-list">
				{#each visible as view (view.id)}
					{@const name = localText(view.name)}
					{@const content = view.content}
					{@const site = appLink(view.url)}
					<li class="app" data-app={view.id}>
						<div class="app-head">
							{#if site}
								<a
									class="app-name"
									href={site}
									target="_blank"
									rel="noopener"
									aria-label={m.profileAppOpenAria({ app: name })}
								>
									<img src={appImage(view.icon)} alt="" width="20" height="20" />
									<span>{name}</span>
									<Icon name="external" size={14} />
								</a>
							{:else}
								<span class="app-name">
									<img src={appImage(view.icon)} alt="" width="20" height="20" />
									<span>{name}</span>
								</span>
							{/if}
							{#if view.usedAt}<time datetime={view.usedAt}>{relativeTime(view.usedAt)}</time>{/if}
						</div>
						{#if content}
							{@const link = contentLink(content)}
							{#if link.href}
								<a
									class="content"
									href={link.href}
									target={link.external ? '_blank' : undefined}
									rel={link.external ? 'noopener' : undefined}>{@render details(content)}</a
								>
							{:else}
								<div class="content">{@render details(content)}</div>
							{/if}
							{#if content.link && appLink(content.link.url)}
								<a class="box-link" href={content.link.url} target="_blank" rel="noopener"
									>{localText(content.link.text)}</a
								>
							{/if}
						{/if}
					</li>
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
		</div>
	</section>
{/if}

<style>
	.profile-apps {
		margin-block-start: 1rem;
		/* grid の子なので、長い URL の幅を親へ伝えない。 */
		min-inline-size: 0;
		max-inline-size: 100%;
	}
	.head,
	.app-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.head {
		margin-block-end: 8px;
	}
	h2 {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.8rem;
		font-weight: 700;
	}
	.manage,
	.box-link {
		color: var(--accent-strong);
		font-size: 0.8rem;
	}
	.panel {
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--surface-1);
	}
	.apps,
	.items {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.app {
		padding: 12px 14px;
	}
	.app + .app {
		border-block-start: 1px solid var(--line);
	}
	.app-name {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-inline-size: 0;
		color: var(--text-strong);
		font-size: 0.88rem;
		font-weight: 600;
		text-decoration: none;
	}
	a.app-name:hover span,
	.manage:hover,
	.box-link:hover {
		text-decoration: underline;
	}
	.app-name img {
		flex: none;
		/* 透明地に黒のロゴが、ダークテーマで沈まないようにする。 */
		background: #fff;
		border-radius: 5px;
	}
	.app-name :global(svg) {
		flex: none;
		color: var(--text-faint);
	}
	time {
		flex: none;
		color: var(--text-muted);
		font-size: 0.75rem;
	}
	.content {
		display: block;
		margin: 6px -6px -4px;
		padding: 4px 6px;
		border-radius: var(--radius-s);
		color: var(--text);
		font-size: 0.9rem;
		line-height: 1.6;
		text-decoration: none;
	}
	a.content:hover,
	a.item:hover {
		background: var(--bg-inset);
	}
	.profile-apps a:focus-visible,
	.toggle:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
		border-radius: var(--radius-s);
	}
	.clamp {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		overflow-wrap: anywhere;
	}
	.two {
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}
	.three {
		-webkit-line-clamp: 3;
		line-clamp: 3;
	}
	.items {
		display: grid;
		gap: 4px;
	}
	.item {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		border-radius: var(--radius-s);
		color: inherit;
		text-decoration: none;
	}
	a.item {
		margin-inline: -6px;
		padding-inline: 6px;
	}
	.item-main {
		flex: 1;
		min-inline-size: 0;
	}
	.item-text {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow-wrap: anywhere;
	}
	.label,
	.item > .note {
		flex: none;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.item-image {
		flex: none;
		inline-size: 48px;
		block-size: 48px;
		border-radius: var(--radius-s);
		object-fit: cover;
	}
	.items.grid {
		grid-template-columns: repeat(auto-fill, minmax(min(150px, 45%), 1fr));
		gap: 2px 16px;
		margin-block-start: 4px;
		font-size: 0.84rem;
	}
	.grid li {
		min-inline-size: 0;
	}
	.grid .label {
		min-inline-size: 2.6em;
	}
	.grid .item-text {
		-webkit-line-clamp: 1;
		line-clamp: 1;
		overflow-wrap: normal;
		word-break: break-all;
	}
	.lead {
		display: block;
		color: var(--text-muted);
		font-size: 0.84rem;
	}
	.body {
		display: block;
		margin-block-start: 2px;
		color: var(--text-strong);
	}
	.box-link {
		display: inline-block;
		margin-block-start: 8px;
	}
	.summary {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.summary-text {
		min-inline-size: 0;
	}
	.title-line {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		overflow-wrap: anywhere;
	}
	.title-line strong {
		color: var(--text-strong);
	}
	.note {
		color: var(--text-muted);
		font-size: 0.82rem;
	}
	.toggle {
		display: block;
		inline-size: 100%;
		padding: 10px 14px;
		border: 0;
		border-block-start: 1px solid var(--line);
		background: none;
		color: var(--accent-strong);
		font: inherit;
		font-size: 0.84rem;
		cursor: pointer;
	}
	.toggle:hover {
		background: var(--bg-inset);
	}
</style>
