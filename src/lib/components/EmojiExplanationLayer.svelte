<script lang="ts">
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import BluemojiMedia from '$lib/components/BluemojiMedia.svelte';
	import { explanationPopover } from '$lib/emoji/explanationPopover.svelte';
	import { explanationText } from '$lib/emoji/explanations';

	/**
	 * 絵文字の解説のポップオーバー（EMOJI-09）。ルートのレイアウトに1つだけ置く。
	 * 触れない吹き出しなので、ポインタの操作は下の要素へ通す。
	 */
	const ID = 'emoji-explanation-popover';
	const MARGIN = 8;
	let popup = $state<HTMLDivElement>();
	let style = $state('');
	const current = $derived(explanationPopover.current);

	$effect(() => {
		const state = current;
		const target = popup;
		if (!state || !target) return;
		const rect = state.anchor.getBoundingClientRect();
		const width = target.offsetWidth;
		const height = target.offsetHeight;
		const left = Math.max(
			MARGIN,
			Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - MARGIN - width),
		);
		// 上に入らなければ下へ出す。
		const above = rect.top - height - MARGIN;
		const top = above >= MARGIN ? above : rect.bottom + MARGIN;
		style = `left:${left}px;top:${top}px;`;
		state.anchor.setAttribute('aria-describedby', ID);
		return () => state.anchor.removeAttribute('aria-describedby');
	});

	// 吹き出しは位置を固定しているので、スクロールしたら閉じる。Escでも閉じる（WCAG 1.4.13）。
	$effect(() => {
		if (!current) return;
		const close = () => explanationPopover.hide();
		const keydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') close();
		};
		const outside = (event: PointerEvent) => {
			if (!current?.anchor.contains(event.target as Node)) close();
		};
		window.addEventListener('scroll', close, { capture: true, passive: true });
		document.addEventListener('keydown', keydown);
		document.addEventListener('pointerdown', outside, true);
		return () => {
			window.removeEventListener('scroll', close, { capture: true });
			document.removeEventListener('keydown', keydown);
			document.removeEventListener('pointerdown', outside, true);
		};
	});
</script>

{#if current}
	<div class="emoji-explanation" id={ID} role="tooltip" bind:this={popup} {style}>
		<span class="emoji-explanation-title">{m.emojiExplanationTitle()}</span>
		<div class="emoji-explanation-head">
			<BluemojiMedia
				class="emoji-explanation-image"
				emoji={current.emoji}
				loading="eager"
				nameTitle={false}
			/>
			<strong class="emoji-explanation-name">{current.name}</strong>
		</div>
		{#if current.explanation}<p class="emoji-explanation-text" lang={i18n.locale}>
				{explanationText(current.explanation, i18n.locale)}
			</p>{/if}
	</div>
{/if}

<style>
	.emoji-explanation {
		position: fixed;
		z-index: 170;
		display: grid;
		gap: 4px;
		max-inline-size: min(300px, calc(100vw - 16px));
		padding: 8px 12px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		box-shadow: var(--shadow-pop);
		color: var(--text);
		font-size: 0.85rem;
		line-height: 1.6;
		pointer-events: none;
	}
	.emoji-explanation-title {
		color: var(--text-faint);
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.04em;
	}
	.emoji-explanation-head {
		display: flex;
		align-items: center;
		gap: 8px;
		min-inline-size: 0;
	}
	.emoji-explanation-head :global(.emoji-explanation-image) {
		display: inline-flex;
		flex: none;
		block-size: 40px;
		min-inline-size: 40px;
		max-inline-size: 80px;
	}
	.emoji-explanation-head :global(.emoji-explanation-image img),
	.emoji-explanation-head :global(.emoji-explanation-image canvas) {
		inline-size: auto;
		block-size: 100%;
		object-fit: contain;
	}
	.emoji-explanation-name {
		min-inline-size: 0;
		color: var(--text-sub);
		font-size: 0.8rem;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.emoji-explanation-text {
		margin: 0;
	}
</style>
