<script lang="ts">
	import { onMount } from 'svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';

	/** リンクカードからのニュース追加（NEWS-06〜08）の確認用。PDS と AppView は e2e で差し替える。 */
	const did = 'did:plc:news-link-card';
	let ready = $state(false);

	onMount(() => {
		session.set({
			did,
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: 'atproto repo:app.bsky.feed.post?action=create' }),
		} as unknown as OAuthSession);
		ready = true;
		return () => {
			composerHost.hide();
			composerHost.clearAllTargets();
			session.set(null);
		};
	});
</script>

<svelte:head><title>News link card E2E</title></svelte:head>

{#if ready}
	<button type="button" onclick={() => composerHost.showWithText('https://example.test/story')}>
		Open composer with article
	</button>
{/if}
