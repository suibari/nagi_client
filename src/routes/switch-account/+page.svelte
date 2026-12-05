<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { m } from '$lib/i18n/i18n.svelte';
	import { registeredAccounts } from '$lib/oauth/accounts.svelte';
	import { oauthReady, session, switchAccount } from '$lib/oauth/session.svelte';
	import { localReturnPath } from '$lib/utils/url';

	// 通知を開いたときの入口（NOTIFY-10）。宛先が今のアカウントと違えば切り替えてから開く。
	let failed = $state(false);
	let started = false;

	$effect(() => {
		if (!$oauthReady || started) return;
		started = true;
		const did = page.url.searchParams.get('did') ?? '';
		const next = localReturnPath(page.url.searchParams.get('next'), page.url.origin) ?? '/';
		if ($session?.did === did) void goto(next, { replaceState: true });
		else if (registeredAccounts.has(did))
			switchAccount(did, next).catch(() => {
				failed = true;
			});
		else void goto('/login', { replaceState: true });
	});
</script>

<section class="auth-card">
	<img class="mark large" src="/nagi_icon.png" alt="" />
	{#if failed}
		<h1>{m.accountSwitchFailed()}</h1>
	{:else}
		<h1>{m.accountSwitching()}</h1>
	{/if}
	<a href="/">{m.backToTimeline()}</a>
</section>
