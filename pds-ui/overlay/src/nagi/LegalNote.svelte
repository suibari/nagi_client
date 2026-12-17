<script lang="ts">
	import { _ } from '../lib/i18n';
	import { NAGI_ORIGIN } from './links';
</script>

<p class="nagi-note nagi-legal">
	{$_('nagi.register.agreeBefore')}<a href={`${NAGI_ORIGIN}/terms`} target="_blank" rel="noopener"
		>{$_('nagi.register.terms')}</a
	>{$_('nagi.register.agreeSeparator')}<a
		href={`${NAGI_ORIGIN}/privacy`}
		target="_blank"
		rel="noopener">{$_('nagi.register.privacy')}</a
	>{$_('nagi.register.agreeAfter')}
</p>
