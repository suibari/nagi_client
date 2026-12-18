<script lang="ts">
	import { _ } from '../lib/i18n';
	import SsoIcon from '../components/SsoIcon.svelte';
	import { arrangeProviders, startSso, ssoErrorKey, type SsoProvider } from './sso';

	interface Props {
		providers: SsoProvider[];
		divider: string;
		lead?: string;
		disabled?: boolean;
	}
	let { providers, divider, lead, disabled = false }: Props = $props();

	const arranged = $derived(arrangeProviders(providers));
	let starting = $state<string | null>(null);
	let errorKey = $state<string | null>(null);

	async function start(provider: string) {
		starting = provider;
		errorKey = null;
		try {
			window.location.href = await startSso(provider);
		} catch (error) {
			console.error('Failed to start external sign-in', error);
			errorKey = ssoErrorKey(error instanceof Error ? error.message : String(error));
			starting = null;
		}
	}

	// 外部サービスから「戻る」で帰ると、押した直後の状態のまま復元される。
	function reset(event: PageTransitionEvent) {
		if (event.persisted) starting = null;
	}
</script>

<svelte:window onpageshow={reset} />

{#snippet button({ provider, name, icon }: SsoProvider)}
	<button
		type="button"
		class="nagi-sso-button"
		onclick={() => start(provider)}
		disabled={disabled || starting !== null}
	>
		<SsoIcon provider={icon} size={20} />
		<span
			>{starting === provider
				? $_('nagi.sso.opening', { values: { provider: name } })
				: $_('nagi.sso.continueWith', { values: { provider: name } })}</span
		>
	</button>
{/snippet}

{#if providers.length > 0}
	<div class="nagi-sso">
		{#if lead}<p class="nagi-sso-lead">{lead}</p>{/if}
		{#each arranged.featured as provider (provider.provider)}{@render button(provider)}{/each}
		{#if arranged.others.length > 0}
			<details>
				<summary
					>{$_('nagi.sso.others', {
						values: {
							names: arranged.others.map(({ name }) => name).join($_('nagi.sso.separator')),
						},
					})}</summary
				>
				{#each arranged.others as provider (provider.provider)}{@render button(provider)}{/each}
			</details>
		{/if}
		{#if errorKey}<p class="nagi-problem" role="alert">{$_(errorKey)}</p>{/if}
		<p class="nagi-divider"><span>{divider}</span></p>
	</div>
{/if}
