<script lang="ts">
	import { _ } from '../lib/i18n';
	import { summarizeScopes } from './consent-summary';

	let { scopes }: { scopes: readonly string[] } = $props();
</script>

<ul class="nagi-consent-summary">
	{#each summarizeScopes(scopes) as key}
		<li>{$_(`nagi.consent.${key}`)}</li>
	{/each}
</ul>
<p class="nagi-note">{$_('nagi.consent.password')}</p>
