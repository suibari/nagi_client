<script lang="ts">
	import { page } from '$app/state';
	import {
		desktopNavGroups,
		isActive,
		isNavMenu,
		handleNavClick,
		navHref,
		visibleNavGroups,
	} from './nav';
	import { featureSwitches } from '$lib/preferences/feature-switches';
	import { m } from '$lib/i18n/i18n.svelte';
	import Icon from './Icon.svelte';
	import NavBadge from './NavBadge.svelte';
	import SidebarMore from './SidebarMore.svelte';
	import { decorateSiblingUrl } from '$lib/sso/links';
	import AccountCard from './AccountCard.svelte';
	import PostButton from './PostButton.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';
	import { defaultScopeForPath } from '$lib/post/scope';
	import { oauthReady } from '$lib/oauth/session.svelte';
	import { guestComposerHost } from '$lib/guest-posts/composer-host.svelte';
</script>

<aside class="sidebar sidebar-left">
	<a class="brand" href="/" aria-label="Nagi home"
		><img class="mark" src="/nagi_icon.png" alt="" /><span>Nagi</span></a
	>
	<nav class="side-nav" aria-label={m.mainNavAria()}>
		{#each visibleNavGroups(desktopNavGroups, $featureSwitches) as group, groupIndex}
			{#if groupIndex > 0}<div class="side-nav-divider" role="separator"></div>{/if}
			{#each group as item (isNavMenu(item) ? item.id : item.href)}
				{#if isNavMenu(item)}
					<SidebarMore menu={item} />
				{:else if item.external}
					<a
						class="side-nav-external"
						href={$session ? decorateSiblingUrl(item.href) : item.href}
						target="_blank"
						rel="noopener"
						title={item.label()}
					>
						<span class="nav-icon"><Icon name={item.icon} /></span>
						<span class="label">{item.label()}</span>
						<Icon name="external" size={16} />
						{#if item.badge}<NavBadge {...item.badge} />{/if}
					</a>
				{:else}
					{@const href = navHref(item.href, Boolean($session))}
					<a
						{href}
						class:active={isActive(page.url.pathname, href)}
						title={item.label()}
						aria-current={isActive(page.url.pathname, href) ? 'page' : undefined}
						onclick={(event) => handleNavClick(event, page.url.pathname, href)}
					>
						<span class="nav-icon">
							<Icon name={item.icon} />
							{#if item.badge && item.badge.style !== 'text'}<NavBadge {...item.badge} />{/if}
							{#if item.iconBadge}<NavBadge {...item.iconBadge} />{/if}
						</span><span class="label">{item.label()}</span>
						{#if item.badge?.style === 'text'}<NavBadge {...item.badge} />{/if}
					</a>
				{/if}
			{/each}
		{/each}
	</nav>
	<div class="spacer"></div>
	{#if $oauthReady}
		<PostButton
			onclick={() =>
				$session
					? composerHost.show(defaultScopeForPath(page.url.pathname))
					: guestComposerHost.show()}
		/>
	{/if}
	<AccountCard />
</aside>

<style>
	@media (min-width: 768px) and (max-width: 899px) {
		.side-nav > .side-nav-external {
			gap: 4px;
		}
	}
</style>
