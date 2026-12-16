<script lang="ts">
	import type { ReactionView } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import Icon from './shell/Icon.svelte';
	import ReactionBar from './ReactionBar.svelte';

	/** お知らせのリアクション（UI-21）。送り手も数も誰にも出さず、ゲストには追加の操作を出さない。 */
	let { subject, reactions }: { subject: { uri: string; cid: string }; reactions: ReactionView[] } =
		$props();

	let pickerOpen = $state(false);
	let pickerButton = $state<HTMLButtonElement>();
</script>

{#if $session || reactions.length}
	<div class="announcement-reactions">
		<ReactionBar
			uri={subject.uri}
			cid={subject.cid}
			{reactions}
			readOnly={!$session}
			bind:pickerOpen
			pickerAnchor={pickerButton}
		/>
		{#if $session}
			<button
				bind:this={pickerButton}
				class="ghost icon-action timeline-action"
				class:active={pickerOpen}
				type="button"
				aria-label={m.addReactionAria()}
				title={m.addReactionAria()}
				aria-expanded={pickerOpen}
				onclick={() => (pickerOpen = !pickerOpen)}><Icon name="emojiPlus" size={18} /></button
			>
		{/if}
	</div>
{/if}

<style>
	.announcement-reactions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem;
	}
</style>
