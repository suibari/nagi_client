<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import { registeredAccounts } from '$lib/oauth/accounts.svelte';
	import { EXPIRY_REMINDER_AFTER_MS, sessionExpiry } from '$lib/oauth/session-expiry.svelte';

	/**
	 * ログインの満了の案内の確認用（AUTH-22・AUTH-23）。?state=expired は満了したアカウント、
	 * ?state=reminder は認可から日数が経った仮のセッションで、アプリの枠が描く案内を出す。
	 */
	const DID = 'did:plc:account-a';
	let ready = $state(false);
	onMount(() => {
		registeredAccounts.remember({ did: DID, handle: 'alice.test', displayName: 'アリス' });
		if (page.url.searchParams.get('state') === 'reminder') {
			localStorage.setItem(
				'nagi.oauth.authorized-at',
				JSON.stringify({ [DID]: Date.now() - EXPIRY_REMINDER_AFTER_MS - 3_600_000 }),
			);
			session.set({
				did: DID,
				fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
				getTokenInfo: async () => ({ scope: 'atproto' }),
			} as unknown as OAuthSession);
		} else {
			sessionExpiry.markExpired(DID);
		}
		ready = true;
		return () => session.set(null);
	});
</script>

{#if ready}<p class="session-expiry-e2e">確認用のページです。</p>{/if}
