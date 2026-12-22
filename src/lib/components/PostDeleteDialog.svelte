<script lang="ts">
	import { errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import Button from '$lib/components/Button.svelte';
	import { onMount, type Snippet } from 'svelte';
	import { m } from '$lib/i18n/i18n.svelte';

	let {
		busy = false,
		error = '',
		title,
		message,
		confirmLabel,
		extra,
		onconfirm,
		oncancel,
	}: {
		busy?: boolean;
		error?: ErrorText;
		/** 投稿以外（ニュースなど）を消すときの見出しと説明。省略時は投稿用の文言。 */
		title?: string;
		message?: string;
		confirmLabel?: string;
		/** 確認文の下に置く追加の選択肢（Bluesky のコピーも消すか、など）。 */
		extra?: Snippet;
		onconfirm: () => void;
		oncancel: () => void;
	} = $props();
	let cancelButton = $state<HTMLElement>();

	onMount(() => cancelButton?.focus());

	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && !busy) oncancel();
	}
	function backdropClick(event: MouseEvent) {
		if (event.target === event.currentTarget && !busy) oncancel();
	}
</script>

<svelte:window onkeydown={keydown} />
<div class="delete-backdrop" role="presentation" onclick={backdropClick}>
	<div class="delete-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title">
		<h2 id="delete-title">{title ?? m.deletePostTitle()}</h2>
		<p>{message ?? m.deletePostConfirmation()}</p>
		{@render extra?.()}
		{#if error}<p class="delete-error" role="alert">{errorTextMessage(error)}</p>
			<ServiceStatusLink failure={error} />{/if}
		<div class="delete-actions">
			<Button
				variant="secondary"
				bind:ref={cancelButton}
				type="button"
				disabled={busy}
				onclick={oncancel}>{m.cancel()}</Button
			>
			<Button variant="danger" type="button" disabled={busy} onclick={onconfirm}>
				{busy ? m.deletingPost() : (confirmLabel ?? m.deletePostConfirm())}
			</Button>
		</div>
	</div>
</div>
