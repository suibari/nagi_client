<script lang="ts">
	import type { FailureText } from '$lib/errors/failure-message';
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import Button from '$lib/components/Button.svelte';
	import { onDestroy, onMount } from 'svelte';
	import { m, dateLocale } from '$lib/i18n/i18n.svelte';
	import { drafts } from '$lib/drafts/drafts.svelte';
	import type { DraftEntry } from '$lib/drafts/drafts.svelte';
	import Icon from './shell/Icon.svelte';
	import Spinner from './Spinner.svelte';
	import { privateStorage } from '$lib/private-space/state.svelte';
	import { session } from '$lib/oauth/session.svelte';

	let {
		cansave,
		restoringid = null,
		restoreError = null,
		onsavecurrent,
		onrestore,
		onclose,
	}: {
		cansave: boolean;
		restoringid?: string | null;
		restoreError?: ({ id: string } & FailureText) | null;
		onsavecurrent: () => void | Promise<void>;
		onrestore: (id: string) => void;
		onclose: () => void;
	} = $props();
	let confirmingId = $state<string | null>(null);
	let closeButton: HTMLButtonElement;

	// サムネイル用の object URL はこのダイアログが所有する（Composer 側の
	// previewUrl とは別物なので、閉じるときにここで解放する）。
	const thumbnails = new Map<string, string>();
	let previews = $state<Record<string, string>>({});

	$effect(() => {
		const wanted = new Map<string, Blob>();
		for (const draft of drafts.entries) {
			if (draft.storage !== 'legacy-device') continue;
			const blob =
				draft.images[0]?.blob ?? draft.linkCards.find((card) => card.thumbnail)?.thumbnail;
			if (blob) wanted.set(draft.id, blob);
		}
		for (const [id, url] of thumbnails) {
			if (!wanted.has(id)) {
				URL.revokeObjectURL(url);
				thumbnails.delete(id);
			}
		}
		for (const [id, blob] of wanted) {
			if (!thumbnails.has(id)) thumbnails.set(id, URL.createObjectURL(blob));
		}
		previews = Object.fromEntries(thumbnails);
	});

	onMount(() => closeButton.focus());
	onDestroy(() => thumbnails.forEach((url) => URL.revokeObjectURL(url)));

	const summary = (draft: DraftEntry) => {
		const text = draft.text.trim() || draft.articleTitle?.trim() || draft.articleTags?.join(' / ');
		if (text) return text;
		if (draft.storage === 'legacy-device' && draft.images.length)
			return m.draftImagesOnly({ count: draft.images.length });
		return m.draftLinkOnly();
	};
	const timestamp = (draft: DraftEntry) =>
		new Date(draft.updatedAt).toLocaleString(dateLocale(), {
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
		});

	const restoring = $derived(restoringid !== null);

	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && !restoring) onclose();
	}
	function backdropClick(event: MouseEvent) {
		if (event.target === event.currentTarget && !restoring) onclose();
	}
	function remove(id: string) {
		if (restoring) return;
		if (confirmingId !== id) {
			confirmingId = id;
			return;
		}
		confirmingId = null;
		void drafts.remove(id);
	}
</script>

<svelte:window onkeydown={keydown} />
<div class="draft-backdrop" role="presentation" onclick={backdropClick}>
	<div class="draft-dialog" role="dialog" aria-modal="true" aria-labelledby="draft-title">
		<header class="draft-dialog-head">
			<h2 id="draft-title">{m.draftListTitle()}</h2>
			<button
				bind:this={closeButton}
				type="button"
				class="icon-action"
				aria-label={m.draftListClose()}
				title={m.draftListClose()}
				disabled={restoring}
				onclick={onclose}><Icon name="close" size={18} /></button
			>
		</header>
		<Button
			variant="primary"
			class="draft-save-current"
			type="button"
			disabled={!cansave || restoring}
			onclick={onsavecurrent}
		>
			<Icon name="draft" size={17} />
			<span>{m.draftSaveCurrent()}</span>
		</Button>
		{#if !drafts.entries.length}
			<p class="draft-empty">{m.draftListEmpty()}</p>
		{:else}
			<ul class="draft-list">
				{#each drafts.entries as draft (draft.id)}
					<li class="draft-item" aria-busy={restoringid === draft.id}>
						{#if previews[draft.id]}<img class="draft-thumb" src={previews[draft.id]} alt="" />{/if}
						<div class="draft-body">
							<p class="draft-text">{summary(draft)}</p>
							<small
								>{timestamp(draft)} · {draft.storage === 'appview'
									? m.draftSynced()
									: m.draftLegacyDevice()}</small
							>
						</div>
						<div class="draft-item-actions">
							<Button
								variant="secondary"
								size="sm"
								type="button"
								disabled={restoring}
								onclick={() => onrestore(draft.id)}>{m.draftRestore()}</Button
							>
							<!-- 1回目はゴミ箱、押すと「削除する？」に変わって2回目で消す。確認中だけ危険の色にする。 -->
							<Button
								variant={confirmingId === draft.id ? 'danger' : 'ghost'}
								size="sm"
								type="button"
								class="draft-delete"
								disabled={restoring}
								aria-label={m.draftDelete()}
								title={confirmingId === draft.id ? m.draftDeleteConfirm() : m.draftDelete()}
								onclick={() => remove(draft.id)}
								onblur={() => (confirmingId === draft.id ? (confirmingId = null) : undefined)}
							>
								{#if confirmingId === draft.id}{m.draftDeleteConfirm()}{:else}<Icon
										name="trash"
										size={16}
									/>{/if}
							</Button>
						</div>
						{#if restoringid === draft.id}
							<p class="draft-restoring" role="status">
								<Spinner inline size="sm" decorative />
								<span>{m.draftRestoring()}</span>
							</p>
						{:else if restoreError?.id === draft.id}
							<p class="draft-restore-error error" role="alert">{restoreError.message}</p>
							<ServiceStatusLink failure={restoreError} />
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		<p class="draft-note">
			{privateStorage.isSpace($session?.did) ? m.draftSyncedNoteSpace() : m.draftSyncedNote()}
		</p>
	</div>
</div>
