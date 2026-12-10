<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { portal } from '$lib/actions/portal';
	import type { BotSpriteView } from '$lib/api/types';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { trackShareClick, type ShareDestination } from '$lib/share/share';
	import { botNowImageFileName, renderBotNowImage } from './share-image';
	import { botNowStatusLabel } from './status';

	/**
	 * UI-18 のダイアログ。押した瞬間の sprite・hour・at を受け取り、開いている間は描き直さない。
	 * navigator.share はユーザー操作の直後でないと拒むブラウザがあるので、先に画像を作り、
	 * 「画像を共有」の押下ではすぐ渡す。
	 */
	let {
		sprite,
		hour,
		at,
		onclose,
	}: { sprite: BotSpriteView; hour: number; at: Date; onclose: () => void } = $props();

	let closeButton = $state<HTMLButtonElement>();
	let file = $state<File>();
	let previewUrl = $state<string>();
	let canShareFile = $state(false);
	let renderFailed = $state(false);
	let shareFailed = $state(false);

	const status = $derived(botNowStatusLabel(sprite.status));

	const track = (destination: ShareDestination) =>
		trackShareClick(destination, 'bot_now', page.route.id);

	onMount(() => {
		closeButton?.focus();
		let cancelled = false;
		let url: string | undefined;
		const time = new Intl.DateTimeFormat(i18n.locale === 'ja' ? 'ja-JP' : 'en-US', {
			timeZone: 'Asia/Tokyo',
			dateStyle: 'long',
			timeStyle: 'short',
		}).format(at);
		renderBotNowImage({ sprite, hour, heading: m.botNowTitle(), status, time })
			.then((blob) => {
				if (cancelled) return;
				const next = new File([blob], botNowImageFileName(at), { type: 'image/png' });
				url = URL.createObjectURL(next);
				file = next;
				previewUrl = url;
				canShareFile =
					typeof navigator.share === 'function' &&
					typeof navigator.canShare === 'function' &&
					navigator.canShare({ files: [next] });
			})
			.catch(() => {
				if (!cancelled) renderFailed = true;
			});
		return () => {
			cancelled = true;
			if (url) URL.revokeObjectURL(url);
		};
	});

	async function share() {
		if (!file) return;
		track('share_sheet');
		shareFailed = false;
		try {
			await navigator.share({ files: [file], title: m.botNowTitle() });
		} catch (e) {
			// 共有シートを閉じただけなら何も出さない。
			if ((e as DOMException)?.name !== 'AbortError') shareFailed = true;
		}
	}

	function save() {
		if (!file || !previewUrl) return;
		track('save_image');
		const link = document.createElement('a');
		link.href = previewUrl;
		link.download = file.name;
		link.click();
	}

	function backdropClick(event: MouseEvent) {
		if (event.target === event.currentTarget) onclose();
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<div class="card-backdrop" onclick={backdropClick} role="presentation" use:portal>
	<div
		class="card-dialog bot-now-share"
		role="dialog"
		aria-modal="true"
		aria-label={m.botNowShareTitle()}
	>
		<div class="card-dialog-head">
			<h2>{m.botNowShareTitle()}</h2>
			<button
				bind:this={closeButton}
				type="button"
				class="ghost icon-action"
				aria-label={m.botNowShareClose()}
				onclick={onclose}
			>
				<Icon name="close" size={18} />
			</button>
		</div>

		{#if renderFailed}
			<p class="bot-now-share-error" role="alert">{m.botNowShareRenderFailed()}</p>
		{:else if previewUrl}
			<p class="bot-now-share-intro">{m.botNowShareIntro()}</p>
			<img
				class="card-preview bot-now-share-preview"
				src={previewUrl}
				alt={m.botNowShareImageAlt({ status })}
				width="1200"
				height="675"
			/>
		{:else}
			<div class="bot-now-share-pending" role="status">
				<Spinner size="sm" inline decorative />{m.botNowShareRendering()}
			</div>
		{/if}

		<div class="card-actions">
			{#if canShareFile}
				<Button variant="primary" type="button" disabled={!file} onclick={() => void share()}>
					<Icon name="share" size={18} />{m.botNowShareSheet()}
				</Button>
			{/if}
			<Button
				variant={canShareFile ? 'secondary' : 'primary'}
				type="button"
				disabled={!file}
				onclick={save}
			>
				<Icon name="download" size={18} />{m.botNowShareSave()}
			</Button>
		</div>
		{#if shareFailed}
			<p class="bot-now-share-error" role="alert">{m.botNowShareFailed()}</p>
		{/if}
	</div>
</div>

<style>
	.bot-now-share-intro {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.bot-now-share-preview {
		block-size: auto;
	}
	.bot-now-share-pending {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		aspect-ratio: 16 / 9;
		margin-top: 12px;
		border: 1px solid var(--line);
		border-radius: var(--radius-s);
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.bot-now-share-error {
		margin: 12px 0 0;
		color: var(--danger);
		font-size: 0.85rem;
	}
</style>
