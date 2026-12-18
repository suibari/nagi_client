<script lang="ts">
	import { _ } from '../lib/i18n';
	import { CONTACT_EMAIL } from './links';
</script>

<footer class="nagi-footer">
	<p>
		{$_('nagi.contact.lead')}<a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>{$_(
			'nagi.contact.trail',
		)}
	</p>
</footer>
