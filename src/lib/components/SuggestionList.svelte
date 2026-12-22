<script lang="ts" generics="T">
	import Spinner from '$lib/components/Spinner.svelte';
	import type { Snippet } from 'svelte';
	import { m } from '$lib/i18n/i18n.svelte';

	// 候補ドロップダウンの器。listbox の a11y・アクティブ行・確定操作をここに集約し、
	// 行の中身だけを呼び出し側の snippet に任せる（@メンション・#タグ・:絵文字で共通）。
	// 検索中はスケルトンを出す: 結果0件と「まだ探している」が同じ見た目だと、
	// 遅いのか該当が無いのか分からない。
	let {
		items,
		activeIndex,
		onchoose,
		keyOf,
		row,
		pending = false,
		listClass = '',
		ariaLabel,
		skeletonRows = 3,
		onactivate,
	}: {
		items: T[];
		activeIndex: number;
		onchoose: (item: T) => void;
		keyOf: (item: T) => string;
		row: Snippet<[T]>;
		pending?: boolean;
		listClass?: string;
		ariaLabel?: string;
		skeletonRows?: number;
		/** マウスを乗せた行を選ぶ。渡した一覧だけ（`:` 候補、EMOJI-14）。 */
		onactivate?: (index: number) => void;
	} = $props();

	let containerEl = $state<HTMLDivElement>();
	// ホバーで選んだ行は画面内へ送らない。端の行で一覧が動くと、ホイールのスクロールと奪い合う。
	let hoveredIndex = -1;

	$effect(() => {
		if (containerEl && activeIndex >= 0) {
			const fromHover = activeIndex === hoveredIndex;
			hoveredIndex = -1;
			if (fromHover) return;
			const activeBtn = containerEl.children[activeIndex] as HTMLElement | undefined;
			activeBtn?.scrollIntoView({ block: 'nearest' });
		}
	});
</script>

{#if items.length}
	<div
		bind:this={containerEl}
		class="mention-suggestions {listClass}"
		role="listbox"
		aria-label={ariaLabel}
	>
		{#each items as item, index (keyOf(item))}
			<button
				type="button"
				class:active={index === activeIndex}
				role="option"
				aria-selected={index === activeIndex}
				onmousedown={(event) => event.preventDefault()}
				onpointermove={onactivate
					? (event) => {
							// 止まったカーソルの上に一覧が出たときの合成イベント（移動量0）では選ばない。
							if (event.pointerType !== 'mouse' || (!event.movementX && !event.movementY)) return;
							if (index === activeIndex) return;
							hoveredIndex = index;
							onactivate(index);
						}
					: undefined}
				onclick={() => onchoose(item)}
			>
				{@render row(item)}
			</button>
		{/each}
	</div>
{:else if pending}
	<div class="mention-suggestions {listClass}" aria-label={ariaLabel} aria-busy="true">
		<Spinner label={m.suggestionsLoading()} />
		{#each { length: skeletonRows } as _, index (index)}
			<div class="suggestion-skeleton" aria-hidden="true">
				<span class="suggestion-skeleton-figure"></span>
				<span class="suggestion-skeleton-copy">
					<span class="suggestion-skeleton-bar"></span>
					<span class="suggestion-skeleton-bar short"></span>
				</span>
			</div>
		{/each}
	</div>
{:else}
	<div class="mention-suggestions {listClass}" aria-label={ariaLabel}>
		<p class="suggestion-status">{m.suggestionsEmpty()}</p>
	</div>
{/if}
