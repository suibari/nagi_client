<script lang="ts">
	import { onMount } from 'svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import { registeredAccounts } from '$lib/oauth/accounts.svelte';
	import SettingsPage from '../../../settings/+page.svelte';

	/**
	 * アカウントのメニューの確認用（AUTH-11）。仮のセッションと登録済みアカウントで、
	 * 設定画面を描く。左メニュー下のアカウント欄はアプリの枠が描く。AppView への呼び出しは e2e で差し替える。
	 */
	let ready = $state(false);
	onMount(() => {
		registeredAccounts.remember({
			did: 'did:plc:account-a',
			handle: 'alice.test',
			displayName: 'アリス',
		});
		registeredAccounts.remember({
			did: 'did:plc:account-b',
			handle: 'bob.test',
			displayName: 'ボブ',
		});
		session.set({
			did: 'did:plc:account-a',
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: 'atproto' }),
		} as unknown as OAuthSession);
		ready = true;
		return () => session.set(null);
	});
</script>

{#if ready}<SettingsPage />{/if}
