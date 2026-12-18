<script lang="ts">
	import { _ } from '../lib/i18n';
	import { getFullUrl, routes } from '../lib/router.svelte';

	let { requestUri }: { requestUri: string | null } = $props();

	const href = $derived(
		requestUri
			? `${getFullUrl(routes.oauthLogin)}?request_uri=${encodeURIComponent(requestUri)}`
			: getFullUrl(routes.oauthLogin),
	);
</script>

<div class="nagi-create-account">
	<p>{$_('nagi.register.haveAccount')}</p>
	<a {href}>{$_('nagi.register.loginLink')}</a>
</div>
