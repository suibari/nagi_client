<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { session } from '$lib/oauth/session.svelte';
	import HomeDigestSetupDialog from './HomeDigestSetupDialog.svelte';

	/** お知らせのリンク（`?setup=home-digest`）から開く準備のモーダル（PROFILE-27）。 */
	const open = $derived(Boolean($session) && page.url.searchParams.get('setup') === 'home-digest');

	/** URL から setup を外す。履歴は積まないので、戻る・再読み込みで開き直さない。 */
	function close() {
		const url = new URL(page.url);
		url.searchParams.delete('setup');
		void goto(`${url.pathname}${url.search}${url.hash}`, {
			replaceState: true,
			noScroll: true,
			keepFocus: true,
		});
	}
</script>

{#if open}<HomeDigestSetupDialog onclose={close} />{/if}
