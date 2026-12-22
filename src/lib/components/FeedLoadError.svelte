<script lang="ts">
	import type { Snippet } from 'svelte';
	import { errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import { m } from '$lib/i18n/i18n.svelte';
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import Icon from './shell/Icon.svelte';

	/** フィードを1件も出せないときの失敗の表示（FEED-32）。 */
	let { error, onretry, children }: { error: ErrorText; onretry: () => void; children?: Snippet } =
		$props();
</script>

<div class="state error">
	<span role="alert">{errorTextMessage(error)}</span>
	<ServiceStatusLink failure={error} />
	<button
		class="icon-action"
		type="button"
		aria-label={m.retry()}
		title={m.retry()}
		onclick={onretry}><Icon name="refresh" size={18} /></button
	>
	{@render children?.()}
</div>
