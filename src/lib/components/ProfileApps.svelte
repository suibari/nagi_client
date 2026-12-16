<script lang="ts">
	import { APPVIEW_URL, getProfileApps } from '$lib/api/appview';
	import type { ProfileAppView, ProfileDetail } from '$lib/api/types';
	import { postHref } from '$lib/feed/post-follow.svelte';
	import { i18n, m, relativeTime } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { attrpgJobName, knownApps, profileApp, type ProfileAppId } from '$lib/profile/apps';
	import { trilinesEntryUrl } from '$lib/trilines/records';
	import Avatar from './Avatar.svelte';
	import Icon from './shell/Icon.svelte';

	/** プロフィールの「使っているアプリ」（PROFILE-13・PROFILE-14）。 */
	let { profile }: { profile: ProfileDetail } = $props();

	let ids = $derived(knownApps(profile.apps));
	// プロフィールを取り直すたびに配列が変わるので、読み直しの判断は文字列で比べる。
	let key = $derived(ids.length ? `${profile.did} ${ids.join()}` : '');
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

	let rows = $derived.by((): { id: ProfileAppId; view?: ProfileAppView }[] => {
		if (!key || loaded?.key !== key) return [];
		const apps = loaded.apps;
		if (!apps) return ids.map((id) => ({ id }));
		return apps.flatMap((view) => (knownApps([view.id]).length ? [{ id: view.id, view }] : []));
	});
	let isOwner = $derived($session?.did === profile.did);
	const imageUrl = (url: string) => (url.startsWith('/') ? APPVIEW_URL + url : url);
</script>

{#snippet when(iso: string)}
	<time datetime={iso}>{relativeTime(iso)}</time>
{/snippet}

{#snippet trilines(view: Extract<ProfileAppView, { id: 'trilinesat' }>)}
	{@const viewer = $session?.did}
	<a
		class="content"
		href={viewer ? trilinesEntryUrl(view.uri, viewer) : postHref(view.uri)}
		target={viewer ? '_blank' : undefined}
		rel={viewer ? 'noopener' : undefined}
	>
		<ol class="lines">
			{#each view.lines as line, index (index)}
				<li>
					<span class="number" aria-hidden="true">{index + 1}</span>
					<span class="clamp two">{line.text}</span>
					{#if line.image}<img
							class="line-image"
							src={imageUrl(line.image.url)}
							alt={line.image.alt}
							loading="lazy"
						/>{/if}
				</li>
			{/each}
		</ol>
	</a>
{/snippet}

{#snippet meyasuat(view: Extract<ProfileAppView, { id: 'meyasuat' }>)}
	<a class="content qa" href={view.url} target="_blank" rel="noopener">
		<span class="question">
			<span class="visually-hidden">{m.profileAppQuestion()}</span>
			<span class="clamp two">{view.question}</span>
		</span>
		<span class="answer">
			<span class="visually-hidden">{m.profileAppAnswer()}</span>
			<span class="clamp three">{view.answer}</span>
		</span>
	</a>
	<a class="box-link" href={view.boxUrl} target="_blank" rel="noopener"
		>{m.profileAppMeyasuatBox()}</a
	>
{/snippet}

{#snippet attrpg(view: Extract<ProfileAppView, { id: 'attrpg' }>)}
	{@const job = attrpgJobName(view.character.job)}
	<a class="content character" href={view.character.url} target="_blank" rel="noopener">
		<Avatar
			actor={{
				displayName: view.character.name,
				avatar: view.character.avatar ?? profile.avatar,
			}}
		/>
		<span class="character-text">
			<span class="character-name">
				<strong>{view.character.name}</strong>
				{#if job}<span class="job">{job}</span>{/if}
			</span>
			{#if view.result}
				<span class="clamp two result">
					{m.profileAppAttrpgResult()}
					<strong
						>{view.result.outcome === 'clear'
							? m.profileAppAttrpgClear()
							: m.profileAppAttrpgGameover()}</strong
					>
					{#if view.result.intro && i18n.locale === 'ja'}{view.result.intro}{/if}
				</span>
			{/if}
		</span>
	</a>
{/snippet}

{#if rows.length}
	<section class="profile-apps" aria-labelledby="profile-apps-heading">
		<div class="head">
			<h2 id="profile-apps-heading">{m.profileAppsHeading()}</h2>
			{#if isOwner}<a class="manage" href="/settings/profile#apps">{m.profileAppsManage()}</a>{/if}
		</div>
		<ul class="panel">
			{#each rows as { id, view } (id)}
				{@const app = profileApp(id)}
				{@const time =
					view?.id === 'attrpg' ? view.result?.createdAt : view ? view.createdAt : undefined}
				<li class="app" data-app={id}>
					<div class="app-head">
						<a
							class="app-name"
							href={app.url}
							target="_blank"
							rel="noopener"
							aria-label={m.profileAppOpenAria({ app: app.name() })}
						>
							<img src={app.icon} alt="" width="20" height="20" />
							<span>{app.name()}</span>
							<Icon name="external" size={14} />
						</a>
						{#if time}{@render when(time)}{/if}
					</div>
					{#if view?.id === 'trilinesat'}{@render trilines(view)}
					{:else if view?.id === 'meyasuat'}{@render meyasuat(view)}
					{:else if view?.id === 'attrpg'}{@render attrpg(view)}{/if}
				</li>
			{/each}
		</ul>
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
		margin: 0;
		padding: 0;
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--surface-1);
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
	.app-name:hover span,
	.manage:hover,
	.box-link:hover {
		text-decoration: underline;
	}
	.app-name img {
		flex: none;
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
	.content:hover {
		background: var(--bg-inset);
	}
	.profile-apps a:focus-visible {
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
	.lines {
		display: grid;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.lines li {
		display: grid;
		grid-template-columns: 1.1em minmax(0, 1fr) auto;
		gap: 8px;
		align-items: start;
	}
	.number {
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.line-image {
		inline-size: 48px;
		block-size: 48px;
		border-radius: var(--radius-s);
		object-fit: cover;
	}
	.question {
		display: block;
		color: var(--text-muted);
		font-size: 0.84rem;
	}
	.answer {
		display: block;
		margin-block-start: 2px;
		color: var(--text-strong);
	}
	.box-link {
		display: inline-block;
		margin-block-start: 8px;
	}
	.character {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.character-text {
		min-inline-size: 0;
	}
	.character-name {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		overflow-wrap: anywhere;
	}
	.character-name strong {
		color: var(--text-strong);
	}
	.job,
	.result {
		color: var(--text-muted);
		font-size: 0.82rem;
	}
	.result strong {
		color: var(--text);
	}
</style>
