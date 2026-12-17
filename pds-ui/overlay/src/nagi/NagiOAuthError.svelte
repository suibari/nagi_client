<script lang="ts">
	import { _ } from '../lib/i18n';
	import { NAGI_LOGIN_URL } from './links';
	import { lastAttemptUrl, ssoErrorKey } from './sso';

	const error = new URLSearchParams(window.location.search).get('error') ?? '';
	const key = ssoErrorKey(error);
	const retryUrl = lastAttemptUrl();
	if (error) console.error('OAuth error', error);
</script>

<div class="nagi-card">
	<h1>{$_(key === 'nagi.sso.errors.denied' ? 'nagi.sso.deniedTitle' : 'oauth.error.title')}</h1>
	<p role="alert">{$_(key)}</p>
	{#if retryUrl}
		<a class="nagi-button" href={retryUrl}>{$_('nagi.sso.chooseAgain')}</a>
		<a class="nagi-alternative" href={NAGI_LOGIN_URL}>{$_('nagi.register.backToNagi')}</a>
	{:else}
		<a class="nagi-button" href={NAGI_LOGIN_URL}>{$_('nagi.register.backToNagi')}</a>
	{/if}
</div>
