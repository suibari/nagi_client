<script lang="ts">
	import { m } from '$lib/i18n/i18n.svelte';
	import { page } from '$app/state';
	import { showsAnnouncements } from '$lib/announcements/announcements';
	import { announcementCenter, railWidth } from '$lib/announcements/center.svelte';
	import { serviceStatusUrl } from '$lib/service-status';
	import AnnouncementCard from '$lib/components/AnnouncementCard.svelte';
	import SidebarSearch from './SidebarSearch.svelte';
	import SidebarBotFeature from './SidebarBotFeature.svelte';
	import SidebarBotNow from './SidebarBotNow.svelte';

	const announcement = $derived(
		railWidth.current && showsAnnouncements(page.url.pathname)
			? announcementCenter.current
			: undefined,
	);
</script>

<!-- 右サイドバーは 1180px 未満で消える。検索ボックスはそのため PC 専用
     （スマホから使えないのは許容した判断）。 -->
<aside class="sidebar sidebar-right">
	<SidebarSearch />
	{#if announcement}<AnnouncementCard {announcement} />{/if}
	<SidebarBotNow />
	<SidebarBotFeature />
	<div class="spacer"></div>
	<footer class="side-footer">
		<a class="suibari-brand" href="https://suibari.com" target="_blank" rel="noreferrer noopener">
			<img src="/suibari_logo.png" alt="suibari.com" width="737" height="158" />
		</a>
		<div class="side-footer-links">
			<a href="/terms">{m.termsLink()}</a><a href="/privacy">{m.privacyLink()}</a><a href="/about"
				>{m.aboutLink()}</a
			><a href={serviceStatusUrl()} target="_blank" rel="noreferrer noopener"
				>{m.serviceStatusLink()}</a
			><span>© Nagi</span>
		</div>
	</footer>
</aside>
