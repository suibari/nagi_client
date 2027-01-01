<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import type { OmikujiPaperView } from '$lib/api/types';
	import Button from '$lib/components/Button.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import ShareActions from '$lib/components/share/ShareActions.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { omikujiLocale } from '$lib/seasonal/omikuji';
	import { omikujiImageFileName, renderOmikujiImage } from '$lib/seasonal/omikuji-image';
	import { nagiPageUrl, trackShareClick, withShareLang } from '$lib/share/share';

	/** 公開URLの無い自分の紙（ゲスト・結ぶ前）のシェアと画像の保存（SEASON-12・SEASON-29）。 */
	let { paper, children }: { paper: OmikujiPaperView; children?: Snippet } = $props();

	const url = $derived(withShareLang(nagiPageUrl('/hatsunagi'), i18n.locale));
	let saving = $state(false);
	let imageFailed = $state(false);

	async function saveImage() {
		if (saving) return;
		trackShareClick('save_image', 'omikuji', page.route.id);
		saving = true;
		imageFailed = false;
		try {
			const blob = await renderOmikujiImage(paper, omikujiLocale(), {
				fortune: m.hatsunagiFortune(),
				closing: m.hatsunagiClosingTitle(),
				event: m.hatsunagiTitle(),
			});
			const href = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = href;
			link.download = omikujiImageFileName(paper.year);
			link.click();
			// すぐに取り消すと、Safari でダウンロードが始まらないことがある。
			setTimeout(() => URL.revokeObjectURL(href), 60_000);
		} catch {
			imageFailed = true;
		} finally {
			saving = false;
		}
	}
</script>

<div class="share">
	<ShareActions {url} kind="omikuji" text={m.hatsunagiShareText({ title: paper.title })} />
	<Button
		variant="ghost"
		disabled={saving || paper.commentStatus === 'writing'}
		onclick={() => void saveImage()}
	>
		<Icon name="download" size={18} />{m.hatsunagiSaveImage()}
	</Button>
	{#if imageFailed}<p class="error" role="alert">{m.hatsunagiImageFailed()}</p>{/if}
	{@render children?.()}
</div>

<style>
	/* 紙（OmikujiPaper）と同じ幅にして、両端をそろえる。 */
	.share {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
		inline-size: min(100%, 400px);
	}
	/* 「リンクをコピー」と「画像を保存」を同じ行に並べるため、共通部品の箱を外す。 */
	.share :global(.share-actions) {
		display: contents;
	}
	.share :global(.btn-primary),
	.share :global(.btn-secondary),
	.share :global(p) {
		grid-column: 1 / -1;
		margin: 0;
	}
	.error {
		color: var(--danger);
		font-size: 0.85rem;
	}
</style>
