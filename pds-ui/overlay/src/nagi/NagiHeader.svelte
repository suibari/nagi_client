<script lang="ts">
	import { locale, localeNames, getSupportedLocales, setLocale, _ } from '../lib/i18n';
	import { NAGI_ORIGIN } from './links';
</script>

<header class="nagi-header">
	<a class="nagi-brand" href={NAGI_ORIGIN}>
		<img src="/nagi_icon.png" alt="" width="32" height="32" />
		<span>Nagi</span>
	</a>
	<div class="nagi-languages" role="group" aria-label={$_('nagi.languageLabel')}>
		{#each getSupportedLocales() as option}
			<button
				type="button"
				lang={option}
				aria-pressed={$locale === option}
				onclick={() => void setLocale(option)}>{localeNames[option]}</button
			>
		{/each}
	</div>
</header>
