<script lang="ts">
	import { tick } from 'svelte';
	import { portal } from '$lib/actions/portal';
	import { m } from '$lib/i18n/i18n.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import type { EmojiView } from '$lib/api/types';
	import { i18n } from '$lib/i18n/i18n.svelte';
	import { explanationText, type EmojiExplanation } from '$lib/emoji/explanations';
	import BluemojiMedia from './BluemojiMedia.svelte';

	/**
	 * 絵文字の右クリック／長押しメニュー（EMOJI-06）。お気に入りの追加・解除と、
	 * 他人のカスタム絵文字の絵文字ミュート（EMOJI-07）・通報を出す。お気に入りの持ち方は呼び出し側が渡す。
	 */
	let {
		label,
		x,
		y,
		favorite,
		canReport,
		muteTarget,
		message = '',
		explanation,
		onfavorite,
		onreport,
		onreportexplanation,
		ondetails,
		onclose,
	}: {
		/** 読み上げ用の絵文字の名前。 */
		label: string;
		x: number;
		y: number;
		favorite: boolean;
		canReport: boolean;
		/** 絵文字ミュートできる他人のカスタム絵文字。無ければ項目を出さない。 */
		muteTarget?: EmojiView;
		/** 満杯などで追加できなかったときの案内。 */
		message?: string;
		/** 先頭に出す絵文字の解説（EMOJI-09）。投稿に付いたリアクションだけが渡す。 */
		explanation?: { emoji: EmojiView; name: string; explanation: EmojiExplanation };
		onfavorite: () => void;
		onreport: () => void;
		/** 解説の報告（EMOJI-12）。解説を出していて、ログイン中のときだけ渡す。 */
		onreportexplanation?: () => void;
		/** えもじずかんの詳細（EMOJI-16）を開く。投稿に付いたカスタム絵文字のリアクションだけが渡す。 */
		ondetails?: () => void;
		onclose: (restoreFocus?: boolean) => void;
	} = $props();

	let popup = $state<HTMLDivElement>();
	let style = $state('');
	let muteMessage = $state('');
	let muting = $state(false);
	const MUTED_NOTICE_MS = 1200;

	async function mute() {
		if (!muteTarget || muting) return;
		muting = true;
		try {
			await mutes.muteEmoji(muteTarget);
			muteMessage = m.emojiMenuMuted();
			setTimeout(() => onclose(), MUTED_NOTICE_MS);
		} catch {
			muteMessage = m.emojiMenuMuteFailed();
			muting = false;
		}
	}

	$effect(() => {
		// 解説は開いた後に届くので、届いたら大きさが変わった分の位置を取り直す。
		void explanation;
		if (!popup) return;
		const target = popup;
		const margin = 8;
		const width = target.offsetWidth;
		const height = target.offsetHeight;
		const left = Math.max(margin, Math.min(x, window.innerWidth - margin - width));
		// 下に入らなければ指の上へ出す（長押しの指でメニューが隠れないように）。
		const top = y + height + margin <= window.innerHeight ? y : Math.max(margin, y - height);
		style = `left:${left}px;top:${top}px;`;
		void tick().then(() =>
			target.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true }),
		);
	});

	$effect(() => {
		const outside = (event: PointerEvent) => {
			if (!popup?.contains(event.target as Node)) onclose();
		};
		const keydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.stopPropagation();
				onclose(true);
			}
		};
		document.addEventListener('pointerdown', outside, true);
		document.addEventListener('keydown', keydown, true);
		return () => {
			document.removeEventListener('pointerdown', outside, true);
			document.removeEventListener('keydown', keydown, true);
		};
	});

	function keydown(event: KeyboardEvent) {
		const items = [...(popup?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
		if (!items.length) return;
		const current = Math.max(0, items.indexOf(document.activeElement as HTMLButtonElement));
		let next: number | undefined;
		if (event.key === 'ArrowDown') next = (current + 1) % items.length;
		if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
		if (event.key === 'Tab') {
			onclose();
			return;
		}
		if (next === undefined) return;
		event.preventDefault();
		items[next]?.focus();
	}
</script>

<div
	class="emoji-context-menu"
	role="menu"
	tabindex="-1"
	aria-label={m.emojiMenuAria({ emoji: label })}
	bind:this={popup}
	{style}
	use:portal
	onkeydown={keydown}
>
	{#if explanation}<div class="explanation" role="none">
			<span class="explanation-title">{m.emojiExplanationTitle()}</span>
			<div class="explanation-head">
				<BluemojiMedia
					class="explanation-image"
					emoji={explanation.emoji}
					loading="eager"
					nameTitle={false}
				/>
				<strong>{explanation.name}</strong>
			</div>
			<p lang={i18n.locale}>{explanationText(explanation.explanation, i18n.locale)}</p>
		</div>{/if}
	{#if ondetails}
		<button type="button" role="menuitem" onclick={ondetails}>{m.emojiExplanationDetails()}</button>
	{/if}
	<button type="button" role="menuitem" onclick={onfavorite}>
		{favorite ? m.emojiMenuRemoveFavorite() : m.emojiMenuAddFavorite()}
	</button>
	{#if muteTarget}
		<button type="button" role="menuitem" disabled={muting} onclick={mute}>
			{m.emojiMenuMute()}
		</button>
	{/if}
	{#if canReport}
		<button type="button" role="menuitem" onclick={onreport}>{m.emojiMenuReport()}</button>
	{/if}
	{#if explanation && onreportexplanation}
		<button type="button" role="menuitem" onclick={onreportexplanation}>
			{m.emojiExplanationReport()}
		</button>
	{/if}
	{#if muteMessage || message}<p class="message" role="status">{muteMessage || message}</p>{/if}
</div>

<style>
	.emoji-context-menu {
		position: fixed;
		z-index: 160;
		display: grid;
		min-inline-size: 180px;
		padding: 4px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		box-shadow: var(--shadow-pop);
	}
	button {
		min-block-size: 40px;
		padding: 8px 12px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 0.9rem;
		text-align: start;
		cursor: pointer;
	}
	button:hover,
	button:focus-visible {
		background: var(--bg);
		outline: none;
	}
	.explanation {
		display: grid;
		gap: 4px;
		max-inline-size: 280px;
		margin: 4px 8px 6px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--line);
		font-size: 0.85rem;
		line-height: 1.6;
	}
	.explanation-title {
		color: var(--text-faint);
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.04em;
	}
	.explanation-head {
		display: flex;
		align-items: center;
		gap: 8px;
		min-inline-size: 0;
	}
	.explanation-head :global(.explanation-image) {
		display: inline-flex;
		flex: none;
		block-size: 40px;
		min-inline-size: 40px;
		max-inline-size: 80px;
	}
	.explanation-head :global(.explanation-image img),
	.explanation-head :global(.explanation-image canvas) {
		inline-size: auto;
		block-size: 100%;
		object-fit: contain;
	}
	.explanation strong {
		min-inline-size: 0;
		color: var(--text-sub);
		font-size: 0.8rem;
		overflow-wrap: anywhere;
	}
	.explanation p {
		margin: 0;
		color: var(--text);
	}
	.message {
		margin: 4px 8px;
		color: var(--text-faint);
		font-size: 0.8rem;
	}
</style>
