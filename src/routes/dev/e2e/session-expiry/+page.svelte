<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { registeredAccounts } from '$lib/oauth/accounts.svelte';
	import { sessionExpiry } from '$lib/oauth/session-expiry.svelte';

	/**
	 * ログインの満了の案内の確認用（AUTH-22）。満了したアカウントを記録し、アプリの枠が描く案内を出す。
	 * ?accounts=2 は端末に別のアカウントも登録した状態にする。
	 */
	const DID = 'did:plc:account-a';
	let ready = $state(false);
	onMount(() => {
		registeredAccounts.remember({ did: DID, handle: 'alice.test', displayName: 'アリス' });
		if (page.url.searchParams.get('accounts') === '2') {
			registeredAccounts.remember({ did: 'did:plc:account-b', handle: 'bob.test' });
		}
		sessionExpiry.markExpired(DID);
		ready = true;
	});
</script>

{#if ready}<p class="session-expiry-e2e">確認用のページです。</p>{/if}
