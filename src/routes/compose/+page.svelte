<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { composeIntentPath, composeIntentText } from '$lib/compose-intent/intent';
	import { m } from '$lib/i18n/i18n.svelte';
	import { oauthReady, session, setOAuthReturnTo } from '$lib/oauth/session.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';

	// POST-14。文面をアドレスと履歴に残さないよう、どちらの行き先へも履歴を置き換えて移る。
	let handled = false;
	$effect(() => {
		if (!$oauthReady || handled) return;
		handled = true;
		const text = composeIntentText(page.url.searchParams);
		if ($session) void openComposer(text);
		else {
			setOAuthReturnTo(composeIntentPath(text));
			void goto('/login', {
				replaceState: true,
				state: { loginReason: text ? 'compose' : undefined },
			});
		}
	});

	async function openComposer(text: string) {
		await goto('/', { replaceState: true });
		composerHost.showWithText(text);
	}
</script>

<svelte:head><title>{m.postModalTitle()} — Nagi</title></svelte:head>

<p class="compose-intent" role="status">{m.loading()}</p>

<style>
	.compose-intent {
		padding: 24px 16px;
	}
</style>
