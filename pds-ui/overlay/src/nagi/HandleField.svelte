<script lang="ts">
	import { _ } from '../lib/i18n';
	import HandleInput from '../components/HandleInput.svelte';
	import { isHandleName } from './registration-errors';

	interface Props {
		value: string;
		domains: string[];
		name: string;
		fullHandle: string;
		checking: boolean;
		available: boolean | null;
		disabled: boolean;
		onInput: (value: string) => void;
	}
	let { value, domains, name, fullHandle, checking, available, disabled, onInput }: Props =
		$props();
</script>

<div class="nagi-field">
	<label for="handle">{$_('nagi.register.handleLabel')}</label>
	<HandleInput
		{value}
		{domains}
		selectedDomain={domains[0] ?? ''}
		placeholder={$_('nagi.register.handlePlaceholder')}
		autocomplete="username"
		{disabled}
		{onInput}
		onDomainChange={() => {}}
	/>
	<p class="nagi-note" aria-live="polite">
		{#if !name}
			{$_('nagi.register.handleHint')}
		{:else if !isHandleName(name)}
			{$_('nagi.errors.handleFormat')}
		{:else if checking}
			{$_('nagi.register.handleChecking')}
		{:else if available === false}
			<span class="nagi-problem">{$_('nagi.register.handleUnavailable')}</span>
		{:else}
			{$_(available ? 'nagi.register.handleAvailable' : 'nagi.register.handlePreview', {
				values: { handle: fullHandle },
			})}
		{/if}
	</p>
</div>
