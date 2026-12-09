<script lang="ts">
	import { onMount } from 'svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import DeleteDataPage from '../../../settings/delete-data/+page.svelte';

	/**
	 * 全データ削除の確認用。仮のセッションで削除画面を描き、AppView と PDS は e2e で差し替える。
	 * `?scope=` で付与済みの scope を変えられる（space の権限の有無を作るため）。
	 */
	let ready = $state(false);
	onMount(() => {
		const scope = new URLSearchParams(location.search).get('scope') ?? 'atproto';
		session.set({
			did: 'did:plc:delete-data-viewer',
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope }),
		} as unknown as OAuthSession);
		ready = true;
		return () => session.set(null);
	});
</script>

{#if ready}<DeleteDataPage />{/if}
