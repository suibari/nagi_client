<script lang="ts">
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import BluemojiMedia from '$lib/components/BluemojiMedia.svelte';
	import { emojiCardHost } from '$lib/emoji/emojiCardHost.svelte';
	import { explanationPopover } from '$lib/emoji/explanationPopover.svelte';
	import { explanationText } from '$lib/emoji/explanations';

	/**
	 * 絵文字の解説のポップオーバー（EMOJI-09）。ルートのレイアウトに1つだけ置く。
	 * 説明の部分だけを tooltip とし、詳細（EMOJI-16）への入口はその外に置く（tooltip は操作要素を持てない）。
	 * 近くの絵文字やリアクションを隠さないよう、ポインタを受けるのは入口のボタンだけにする。
	 */
	const ID = 'emoji-explanation-popover';
	const MARGIN = 8;
	let popup = $state<HTMLDivElement>();
	let details = $state<HTMLButtonElement>();
	let style = $state('');
	const current = $derived(explanationPopover.current);

	$effect(() => {
		explanationPopover.surface = popup;
		explanationPopover.focusDetails = () => {
			if (!details) return false;
			details.focus({ preventScroll: true });
			return true;
		};
		return () => {
			explanationPopover.surface = undefined;
			explanationPopover.focusDetails = undefined;
		};
	});

	function openDetails() {
		const state = current;
		if (!state) return;
		explanationPopover.hide();
		// 詳細を閉じたら、開いた絵文字へフォーカスを戻す。
		if (state.anchor.isConnected) explanationPopover.refocus(state.anchor);
		emojiCardHost.open({ item: { emoji: state.emoji }, fallback: state.explanation });
	}

	function detailsKeydown(event: KeyboardEvent) {
		const anchor = current?.anchor;
		if (!anchor || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
		if (event.shiftKey) {
			event.preventDefault();
			explanationPopover.refocus(anchor);
			return;
		}
		// 対象へフォーカスを戻してから既定の Tab を進めれば、対象の次の要素へ移る。
		explanationPopover.hide();
		explanationPopover.refocus(anchor);
	}

	function focusout(event: FocusEvent) {
		const next = event.relatedTarget;
		if (explanationPopover.contains(next) || next === current?.anchor) return;
		explanationPopover.hide();
	}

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
			if (event.key !== 'Escape') return;
			const anchor = current?.anchor;
			const inside = explanationPopover.contains(document.activeElement);
			close();
			if (inside && anchor?.isConnected) explanationPopover.refocus(anchor);
		};
		const outside = (event: PointerEvent) => {
			const target = event.target as Node;
			if (!current?.anchor.contains(target) && !explanationPopover.contains(target)) close();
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
	<div class="emoji-explanation" bind:this={popup} {style} onfocusout={focusout}>
		<div class="emoji-explanation-body" id={ID} role="tooltip">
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
			{#if current.note}<p class="emoji-explanation-note">{current.note}</p>{/if}
		</div>
		<button
			type="button"
			class="emoji-explanation-details"
			bind:this={details}
			aria-label={m.emojiGuideDetailsAria({ name: current.name })}
			onpointerenter={(event) => {
				if (event.pointerType === 'mouse') explanationPopover.stay();
			}}
			onpointerleave={(event) => {
				if (event.pointerType === 'mouse') explanationPopover.leave();
			}}
			onclick={openDetails}
			onkeydown={detailsKeydown}>{m.emojiExplanationDetails()}</button
		>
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
	.emoji-explanation-body {
		display: grid;
		gap: 4px;
	}
	.emoji-explanation-details {
		justify-self: end;
		min-block-size: 32px;
		padding: 4px 12px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: transparent;
		color: var(--text-sub);
		font: inherit;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
		pointer-events: auto;
	}
	.emoji-explanation-details:hover {
		background: var(--bg-hover);
		color: var(--text);
	}
	.emoji-explanation-details:focus-visible {
		outline: 2px solid var(--accent-strong);
		outline-offset: 2px;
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
	.emoji-explanation-text,
	.emoji-explanation-note {
		margin: 0;
	}
	.emoji-explanation-note {
		color: var(--text-sub);
		font-size: 0.8rem;
		font-weight: 600;
	}
</style>
