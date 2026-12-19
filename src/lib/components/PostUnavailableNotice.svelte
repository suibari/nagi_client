<script lang="ts">
	import type { PostView } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import Icon from './shell/Icon.svelte';

	let {
		reason,
		authorDid,
	}: {
		reason?: PostView['unavailableReason'];
		authorDid?: string;
	} = $props();

	let title = $derived(
		reason === 'moderation-policy'
			? m.postModerationRejected()
			: reason === 'operator-hidden'
				? m.postOperatorHidden()
				: reason === 'processing-failed'
					? m.postProcessingFailed()
					: reason === 'account-inactive'
						? m.postAccountInactive()
						: m.postDeleted(),
	);
	// FEED-28。知らない理由は削除と同じ見た目にする。
	let warning = $derived(
		reason === 'moderation-policy' ||
			reason === 'processing-failed' ||
			reason === 'operator-hidden',
	);

	// 「あなたのPDS」は投稿者本人にしか成り立たない。スレッド内の他人の返信や引用先でも
	// 出てしまわないよう、ここで絞る。ゲスト投稿には PDS が無いので mine 相当は使わない。
	let showPdsNote = $derived(
		(reason === 'moderation-policy' || reason === 'processing-failed') &&
			Boolean(authorDid) &&
			$session?.did === authorDid,
	);
</script>

<div class="post-unavailable" class:warning role="status">
	<Icon name={warning ? 'warning' : 'trash'} size={18} />
	<div>
		<strong>{title}</strong>
		{#if showPdsNote}<p>{m.postModerationPdsNote()}</p>{/if}
	</div>
</div>

<style>
	.post-unavailable {
		display: flex;
		align-items: flex-start;
		gap: 0.55rem;
		padding: 0.7rem 0;
		color: var(--text-muted);
	}
	.post-unavailable.warning {
		color: var(--text);
	}
	.post-unavailable :global(svg) {
		flex: 0 0 auto;
		margin-top: 0.1rem;
		color: var(--warning);
	}
	.post-unavailable strong {
		display: block;
		font-size: 0.94rem;
	}
	.post-unavailable p {
		margin: 0.22rem 0 0;
		font-size: 0.82rem;
		line-height: 1.45;
		color: var(--text-muted);
	}
</style>
