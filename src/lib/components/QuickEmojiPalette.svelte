<script lang="ts">
	import {
		hiddenReactionEmoji,
		refreshChoicesOperatorHidden,
		withoutHiddenChoices,
	} from '$lib/emoji/hiddenEmoji';
	import PreferencesSyncNotice from './PreferencesSyncNotice.svelte';
	import { preferences } from '$lib/preferences/preferences.svelte';
	import { untrack } from 'svelte';
	import { portal } from '$lib/actions/portal';
	import type { EmojiView } from '$lib/api/types';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import { searchEmojiSuggestions, type EmojiSearchResult } from '$lib/emoji/emojiSearch';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import {
		buildQuickReactionChoices,
		getPreparedCustomSuggestionPool,
		loadReactionUsage,
		prepareReactionPalette,
		reactionChoiceKey,
		recentReactionChoices,
		recordReactionUsage,
		SAFE_UNICODE_REACTIONS,
		type ReactionChoice,
		type ReactionUsage,
	} from '$lib/emoji/reactionUsage';
	import {
		addFavorite,
		favoritesFull,
		insertFavorite,
		loadFavorites,
		removeFavorite,
		saveFavorites,
	} from '$lib/emoji/favorites';
	import { createEmojiDrag, type DropZone } from '$lib/emoji/emojiDrag.svelte';
	import {
		loadUnicodeEmojiIndex,
		searchUnicodeEmojis,
		type UnicodeEmoji,
	} from '$lib/emoji/unicodeSearch';
	import BluemojiMedia from './BluemojiMedia.svelte';
	import EmojiContextMenu from './EmojiContextMenu.svelte';
	import EmojiPicker from './EmojiPicker.svelte';
	import { emojiSize } from '$lib/emoji/emojiSize.svelte';
	import ReportDialog from './ReportDialog.svelte';
	import { contextMenuTrigger } from '$lib/actions/context-menu';
	import Icon from './shell/Icon.svelte';
	import Spinner from './Spinner.svelte';
	import {
		reactionSuggestions,
		SUGGESTION_COUNT,
		type ReactionSuggestion,
		type ReactionSuggestionState,
	} from '$lib/emoji/reactionSuggestions';
	import { suggestionMeaningText } from '$lib/emoji/suggestionMeaning';

	let {
		open = $bindable(false),
		anchor,
		unicodeEmojiOnly = false,
		restoreFocusOnSelect = true,
		select,
		close,
		ariaLabel = m.quickReactionAria(),
		choiceAriaLabel = (emoji: string) => m.reactWithAria({ emoji }),
		suggest,
	}: {
		open?: boolean;
		anchor?: HTMLElement;
		unicodeEmojiOnly?: boolean;
		restoreFocusOnSelect?: boolean;
		select: (emoji: string | EmojiView) => void;
		close?: () => void;
		ariaLabel?: string;
		choiceAriaLabel?: (emoji: string) => string;
		/** 「おすすめ」を出す投稿と、除く絵文字（自分が付けたもの）。開いた時点の値を使う（EMOJI-15）。 */
		suggest?: { uri: string; exclude: string[] };
	} = $props();

	let fullPickerOpen = $state(false);
	let failedCustomUris = $state<string[]>([]);
	let quickPickerStyle = $state('');
	let quickItems = $state<ReactionChoice[]>([]);
	let favorites = $state<ReactionChoice[]>([]);
	const visibleFavorites = $derived(
		withoutHiddenChoices(
			unicodeEmojiOnly ? favorites.filter((item) => item.kind === 'unicode') : favorites,
		),
	);
	const QUICK_COLUMNS = 6;
	let usage = $state<ReactionUsage[]>([]);
	const recentItems = $derived(
		recentReactionChoices(
			withoutHiddenChoices(
				unicodeEmojiOnly ? usage.filter((item) => item.kind === 'unicode') : usage,
			),
			QUICK_COLUMNS,
			failedCustomUris,
			new Set(favorites.map(reactionChoiceKey)),
		),
	);
	let quickQuery = $state('');
	/** サーバーの検索結果（名前 + 意味）。どの検索語に対する結果かも持つ。 */
	let quickSearchResult = $state<{ q: string; result: EmojiSearchResult }>();
	let quickSearchRequestId = 0;
	let unicodeIndex = $state<UnicodeEmoji[]>([]);
	let unicodeRequested = false;
	const dragHintId = $props.id();
	let flashKey = $state<string>();
	let announcement = $state('');
	// EMOJI-06: 絵文字の右クリック／長押しメニューと、そこから開く通報。
	let menu = $state<{ choice: ReactionChoice; x: number; y: number; message?: string }>();
	let reportEmoji = $state<EmojiView>();
	let finePointer = $state(false);
	// ドラッグでお気に入りを編集したら、開いた時点のスナップショットで
	// localStorage を上書きさせない（下の prepareReactionPalette 参照）。
	let favoritesDirty = false;
	const QUICK_MIN_COLUMNS = 3;
	// 位置の計算で決めた1行の列数。「おすすめ」はこれを超えて折り返さない（EMOJI-15）。
	let quickColumns = $state(QUICK_COLUMNS);
	const quickSearching = $derived(quickQuery.trim().length > 0);
	// カスタム絵文字を常に先に並べる。それぞれの中は名前の一致 → 意味の近さの順（AppView が決める）。
	// 応答待ちの間は、手元の Unicode 検索（名前の一致だけ）を即座に出しておく。
	const quickResults = $derived.by(() => {
		const q = quickQuery.trim();
		if (!q) return [] as ReactionChoice[];
		const remote = quickSearchResult?.q === q ? quickSearchResult.result : undefined;
		const custom: ReactionChoice[] = (remote?.custom ?? [])
			.filter((emoji) => !failedCustomUris.includes(emoji.uri))
			.slice(0, 12)
			.map((emoji) => ({ kind: 'custom', emoji }));
		const unicode: ReactionChoice[] = (
			remote?.unicode ?? searchUnicodeEmojis(unicodeIndex, q, 24)
		).map((item) => ({ kind: 'unicode', emoji: item.emoji }));
		return [...custom, ...unicode];
	});

	$effect(() => {
		const q = quickQuery.trim();
		const requestId = ++quickSearchRequestId;
		if (!q || unicodeEmojiOnly) return;
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const result = await searchEmojiSuggestions({
					q,
					limit: 24,
					includeUnicode: true,
					locale: i18n.locale,
					signal: controller.signal,
				});
				if (requestId === quickSearchRequestId) quickSearchResult = { q, result };
			} catch {
				// 手元の Unicode 検索を出したままにする。次の入力で再試行する。
			}
		}, 250);
		return () => {
			controller.abort();
			clearTimeout(timer);
		};
	});

	async function ensureUnicodeIndex() {
		if (unicodeRequested) return;
		unicodeRequested = true;
		try {
			unicodeIndex = await loadUnicodeEmojiIndex(i18n.locale);
		} catch {
			unicodeRequested = false;
		}
	}

	$effect(() => {
		if (!open || fullPickerOpen) return;
		const wasSynced = untrack(() => preferences.synced);
		const cacheVersion = preferences.cacheVersion;
		favoritesDirty = false;
		flashKey = undefined;
		announcement = '';
		const usageSnapshot = untrack(loadReactionUsage);
		const failedSnapshot = untrack(() => failedCustomUris);
		const favoriteSnapshot = untrack(loadFavorites);
		const did = $session?.did;
		const preparedPool =
			did && !unicodeEmojiOnly ? getPreparedCustomSuggestionPool(did) : undefined;
		// 照会の結果やミュートの変化で、開いている最中のパレットを作り直さない。
		const displayFavorites = untrack(() =>
			withoutHiddenChoices(
				unicodeEmojiOnly
					? favoriteSnapshot.filter((item) => item.kind === 'unicode')
					: favoriteSnapshot,
			),
		);
		const displayUsage = untrack(() =>
			withoutHiddenChoices(
				unicodeEmojiOnly ? usageSnapshot.filter((item) => item.kind === 'unicode') : usageSnapshot,
			),
		);
		if (!unicodeEmojiOnly)
			untrack(() => refreshChoicesOperatorHidden([...favoriteSnapshot, ...usageSnapshot]));
		const favoriteKeys = new Set(favoriteSnapshot.map(reactionChoiceKey));
		const localRecent = recentReactionChoices(
			displayUsage,
			QUICK_COLUMNS,
			failedSnapshot,
			favoriteKeys,
		);
		quickQuery = '';
		favorites = favoriteSnapshot;
		usage = usageSnapshot;
		quickItems =
			displayFavorites.length || localRecent.length
				? []
				: buildQuickReactionChoices(displayUsage, preparedPool ?? [], failedSnapshot);
		// 開いている最中には候補を差し替えない。検証・候補取得結果は次回表示から使う。
		if (did && !unicodeEmojiOnly)
			void prepareReactionPalette(did, usageSnapshot, favoriteSnapshot)
				.then((prepared) => {
					// ドラッグで編集した後は、開いた時点のスナップショットで巻き戻さない。
					if (
						favoritesDirty ||
						!wasSynced ||
						$session?.did !== did ||
						preferences.cacheVersion !== cacheVersion
					)
						return;
					saveFavorites(prepared.favorites);
				})
				.catch(() => undefined);
	});

	// EMOJI-15: 開いたときに1回だけ引き、開いている間は並びを変えない。
	// 位置の見積もり（estimateQuickHeight）が読み込み中の行を見込めるよう、位置の $effect より先に置く。
	let suggestion = $state<ReactionSuggestionState>();
	let suggestionFocus = $state<string>();
	const suggestionIdPrefix = `${dragHintId}-suggest`;
	// 画像を読めない分は詰めて1行に収まる数にする。開いた後にミュートした分は消すだけで繰り上げない。
	const shownSuggestions = $derived(
		suggestion?.kind === 'ready'
			? suggestion.items
					.filter(({ emoji }) => !failedCustomUris.includes(emoji.uri))
					.slice(0, Math.min(SUGGESTION_COUNT, quickColumns))
					.filter(({ emoji }) => !hiddenReactionEmoji(emoji))
			: [],
	);
	const suggestionMeaning = (item: ReactionSuggestion) =>
		suggestionMeaningText(item.explanation, i18n.locale);
	const focusedSuggestion = $derived(
		shownSuggestions.find(({ emoji }) => emoji.uri === suggestionFocus),
	);
	$effect(() => {
		suggestionFocus = undefined;
		const did = $session?.did;
		const target = untrack(() => suggest);
		if (!open || !did || !target || unicodeEmojiOnly) {
			suggestion = undefined;
			return;
		}
		suggestion = { kind: 'loading' };
		const controller = new AbortController();
		reactionSuggestions
			.load({ viewer: did, uri: target.uri, exclude: target.exclude, signal: controller.signal })
			.then(
				(state) => {
					if (!controller.signal.aborted) suggestion = state;
				},
				() => undefined,
			);
		return () => controller.abort();
	});

	// Shift+クリックのヒントとドラッグは、マウス相当のポインタを持つ端末だけの機能。
	// この $effect は位置計算より先に宣言する（estimateQuickHeight がヒント行の
	// 高さを見込むため、初回の推定に間に合わせる必要がある）。
	$effect(() => {
		const query = window.matchMedia('(hover: hover) and (pointer: fine)');
		const apply = () => (finePointer = query.matches);
		apply();
		query.addEventListener('change', apply);
		return () => query.removeEventListener('change', apply);
	});

	// 小（倍率1）は変更前と同じ寸法。中・大の CSS は components.css の :root[data-emoji-size]（EMOJI-08）。
	const QUICK_GAP = 4;
	const QUICK_LABEL = 17;
	const QUICK_HINT = 21;
	const quickCell = $derived(38 * emojiSize.pickScale + QUICK_GAP);
	function estimateQuickHeight(columns: number) {
		const favoriteRows = Math.ceil(visibleFavorites.length / columns);
		const recentCount = recentItems.length || quickItems.length;
		const recentRows = recentCount ? Math.ceil(recentCount / columns) : 0;
		const labels = (favoriteRows ? QUICK_LABEL : 0) + (recentItems.length ? QUICK_LABEL : 0);
		const body = labels + (favoriteRows + recentRows) * quickCell;
		const suggested = suggestion && suggestion.kind !== 'unavailable' ? QUICK_LABEL + quickCell : 0;
		return (
			16 + suggested + Math.max(body, quickCell * 3) + (finePointer ? QUICK_HINT : 0) + 40 + 39
		);
	}

	$effect(() => {
		if (!open || !anchor || fullPickerOpen) return;
		const updatePosition = () => {
			const rect = anchor.getBoundingClientRect();
			const margin = 12;
			const minColumn = 34 * emojiSize.pickScale + QUICK_GAP;
			// 6列が入る幅まで広げ、画面に入らなければ列を減らす。小は従来の 336px のまま。
			const desiredWidth = Math.max(336, 18 + QUICK_COLUMNS * minColumn - QUICK_GAP);
			const width = Math.min(desiredWidth, window.innerWidth - margin * 2);
			const innerWidth = Math.max(0, width - 18);
			const columns = Math.max(
				QUICK_MIN_COLUMNS,
				Math.min(QUICK_COLUMNS, Math.floor((innerWidth + QUICK_GAP) / minColumn)),
			);
			quickColumns = columns;
			const left = Math.min(Math.max(margin, rect.left), window.innerWidth - margin - width);
			const estimatedHeight = estimateQuickHeight(columns);
			const openAbove = rect.top > estimatedHeight + margin;
			const desiredTop = openAbove ? rect.top - estimatedHeight - 8 : rect.bottom + 8;
			const top = Math.min(desiredTop, window.innerHeight - margin - estimatedHeight);
			quickPickerStyle = `top:${Math.max(margin, top)}px;left:${left}px;width:${width}px;--quick-columns:${columns};`;
		};
		const handleKeydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') closePalette();
		};
		// ドラッグでお気に入りの行数が変わるたびにポップオーバーが跳ねないよう、
		// 初回の測定は追跡しない。代わりに開き直すまで位置は固定される。
		untrack(updatePosition);
		window.addEventListener('resize', updatePosition);
		window.addEventListener('scroll', updatePosition, true);
		window.addEventListener('keydown', handleKeydown);
		return () => {
			window.removeEventListener('resize', updatePosition);
			window.removeEventListener('scroll', updatePosition, true);
			window.removeEventListener('keydown', handleKeydown);
		};
	});

	function closePalette(restoreFocus = true) {
		open = false;
		fullPickerOpen = false;
		close?.();
		if (restoreFocus) requestAnimationFrame(() => anchor?.focus());
	}

	function markCustomUnavailable(uri: string) {
		if (!failedCustomUris.includes(uri)) failedCustomUris = [...failedCustomUris, uri];
		const notFailed = (item: ReactionChoice) => item.kind !== 'custom' || item.emoji.uri !== uri;
		favorites = favorites.filter(notFailed);
		const failedIndex = quickItems.findIndex(
			(item) => item.kind === 'custom' && item.emoji.uri === uri,
		);
		if (failedIndex < 0) return;
		const remaining = quickItems.filter(notFailed);
		const used = new Set(remaining.map(reactionChoiceKey));
		const fallback = SAFE_UNICODE_REACTIONS.find((emoji) => !used.has(emoji));
		if (fallback) remaining.splice(failedIndex, 0, { kind: 'unicode', emoji: fallback });
		quickItems = remaining.slice(0, QUICK_COLUMNS);
	}

	/** keepOpen は Shift+クリック。Discord と同じく閉じずに続けて選べる。 */
	function choose(emoji: string | EmojiView, keepOpen = false) {
		usage = recordReactionUsage(loadReactionUsage(), emoji);
		select(emoji);
		if (!keepOpen) {
			closePalette(restoreFocusOnSelect);
			return;
		}
		// 同じタイルを連打してもアニメを再生し直すため、いったん外してから付け直す。
		const key = reactionChoiceKey(
			typeof emoji === 'string' ? { kind: 'unicode', emoji } : { kind: 'custom', emoji },
		);
		flashKey = undefined;
		requestAnimationFrame(() => (flashKey = key));
	}

	type DragSource = 'favorites' | 'recent' | 'quick' | 'search';
	type DragPayload = { source: DragSource; choice: ReactionChoice; index: number };

	const drag = createEmojiDrag<DragPayload>({ onDrop: applyDrop });
	const labelOf = (choice: ReactionChoice) =>
		choice.kind === 'custom' ? displayEmojiName(choice.emoji.name) : choice.emoji;

	function commitFavorites(next: ReactionChoice[]) {
		favoritesDirty = true;
		favorites = next;
	}

	const canReportChoice = (choice: ReactionChoice) =>
		Boolean($session) && choice.kind === 'custom' && choice.emoji.did !== $session?.did;

	function toggleMenuFavorite() {
		if (!menu) return;
		const { choice } = menu;
		const key = reactionChoiceKey(choice);
		if (favorites.some((item) => reactionChoiceKey(item) === key)) {
			commitFavorites(removeFavorite(favorites, key));
			announcement = m.emojiFavoriteRemoved({ emoji: labelOf(choice) });
			menu = undefined;
			return;
		}
		const next = addFavorite(favorites, choice.emoji);
		// 満杯なら元の配列が返る。既存のお気に入りは落とさず、追加できないことを示す。
		if (next === favorites) {
			menu = { ...menu, message: m.emojiFavoritesFull() };
			return;
		}
		commitFavorites(next);
		announcement = m.emojiFavoriteAdded({ emoji: labelOf(choice) });
		menu = undefined;
	}

	function reportMenuEmoji() {
		if (!menu || menu.choice.kind !== 'custom') return;
		reportEmoji = menu.choice.emoji;
		menu = undefined;
		closePalette(false);
	}

	/**
	 * ドロップ位置を「お気に入り配列の何番目に差し込むか」に直す。
	 * タイルの右半分に落としたらその次。末尾タイルの右半分＝末尾追加になる。
	 */
	function insertionIndex(zone: { kind: string; index?: number; after?: boolean }) {
		if (zone.kind !== 'favorite' || zone.index === undefined) return favorites.length;
		const target = visibleFavorites[zone.index];
		const index = target
			? favorites.findIndex((item) => reactionChoiceKey(item) === reactionChoiceKey(target))
			: -1;
		return index < 0 ? favorites.length : index + (zone.after ? 1 : 0);
	}

	/**
	 * 「最近使った」からお気に入りへはコピー（履歴 localStorage は触らない）。
	 * お気に入りからバーへドロップすると外す。お気に入り同士は並び替え。
	 */
	function applyDrop(payload: DragPayload, zone: DropZone | undefined) {
		if (!zone) return;
		const { choice, source, index } = payload;
		const key = reactionChoiceKey(choice);
		if (zone.kind !== 'favorite' && zone.kind !== 'bar') return;
		if (source === 'favorites') {
			if (zone.kind === 'bar') {
				commitFavorites(removeFavorite(favorites, key));
				announcement = m.emojiFavoriteRemoved({ emoji: labelOf(choice) });
				return;
			}
			if (
				zone.index !== undefined &&
				(zone.index + (zone.after ? 1 : 0) === index ||
					zone.index + (zone.after ? 1 : 0) === index + 1)
			)
				return;
			const from = favorites.findIndex((item) => reactionChoiceKey(item) === key);
			if (from < 0) return;
			// 自分を抜いた分、後ろ向きの移動先はひとつ手前にずれる。
			let to = insertionIndex(zone);
			if (from < to) to -= 1;
			if (to === from) return;
			const next = [...favorites];
			const [moved] = next.splice(from, 1);
			next.splice(to, 0, moved);
			saveFavorites(next);
			commitFavorites(next);
			announcement = m.emojiFavoriteMoved({ position: to + 1 });
			return;
		}
		if (favoritesFull(favorites)) {
			announcement = m.emojiFavoritesFull();
			return;
		}
		const next = insertFavorite(favorites, choice.emoji, insertionIndex(zone));
		if (next === favorites) return;
		commitFavorites(next);
		quickItems = quickItems.filter((item) => reactionChoiceKey(item) !== key);
		announcement = m.emojiFavoriteAdded({ emoji: labelOf(choice) });
	}

	/** キーボードだけの利用者がお気に入りを外せる唯一の経路。並び替えは設定画面へ。 */
	function favoriteKeydown(event: KeyboardEvent, source: DragSource, choice: ReactionChoice) {
		if (source !== 'favorites') return;
		if (event.key !== 'Delete' && event.key !== 'Backspace') return;
		event.preventDefault();
		commitFavorites(removeFavorite(favorites, reactionChoiceKey(choice)));
		announcement = m.emojiFavoriteRemoved({ emoji: labelOf(choice) });
	}

	const draggingKey = $derived(drag.payload ? reactionChoiceKey(drag.payload.choice) : undefined);

	/**
	 * どのタイルのどちら側に差し込まれるかを示すキャレット。
	 * ドロップ位置が末尾（最後のタイルの右）のときだけ 'after' になる。
	 */
	function dropCaret(source: DragSource, index: number) {
		if (source !== 'favorites' || !drag.dragging) return undefined;
		const zone = drag.zone;
		if (zone?.kind !== 'favorite' || zone.index === undefined) return undefined;
		const at = zone.index + (zone.after ? 1 : 0);
		if (drag.payload?.source === 'favorites') {
			const from = drag.payload.index;
			if (at === from || at === from + 1) return undefined;
		}
		if (at === index) return 'before';
		if (at === visibleFavorites.length && index === visibleFavorites.length - 1) return 'after';
		return undefined;
	}
	const dropBarLabel = $derived.by(() => {
		if (drag.payload?.source === 'favorites') return m.quickReactionDropRemove();
		if (favoritesFull(favorites)) return m.emojiFavoritesFull();
		return m.quickReactionDropFavorite();
	});
</script>

{#snippet quickChoice(item: ReactionChoice, source: DragSource, index: number)}
	{@const key = reactionChoiceKey(item)}
	<button
		class="reaction-quick-item"
		class:flash={flashKey === key}
		class:dragging={draggingKey === key}
		class:drop-before={dropCaret(source, index) === 'before'}
		class:drop-after={dropCaret(source, index) === 'after'}
		data-emoji-drop={source === 'favorites' ? 'favorite' : undefined}
		data-emoji-drop-index={source === 'favorites' ? index : undefined}
		aria-label={choiceAriaLabel(labelOf(item))}
		aria-describedby={source === 'favorites' ? dragHintId : undefined}
		onclick={(event) => {
			// ドラッグ直後の互換 click でリアクションを飛ばさない。
			if (drag.justDragged) return;
			choose(item.emoji, event.shiftKey);
		}}
		onpointerdown={(event) => drag.start(event, { source, choice: item, index })}
		onpointermove={drag.move}
		onpointerup={drag.end}
		onpointercancel={drag.end}
		onlostpointercapture={drag.end}
		onkeydown={(event) => favoriteKeydown(event, source, item)}
		use:contextMenuTrigger={{ onopen: (x, y) => (menu = { choice: item, x, y }) }}
	>
		{#if item.kind === 'custom'}
			<BluemojiMedia
				emoji={item.emoji}
				onunavailable={() => markCustomUnavailable(item.emoji.uri)}
			/>
		{:else}
			{item.emoji}
		{/if}
	</button>
{/snippet}

{#snippet suggestionChoice(item: ReactionSuggestion, index: number)}
	{@const meaning = suggestionMeaning(item)}
	<button
		class="reaction-quick-item"
		class:flash={flashKey === item.emoji.uri}
		aria-label={choiceAriaLabel(labelOf({ kind: 'custom', emoji: item.emoji }))}
		aria-describedby={meaning ? `${suggestionIdPrefix}-${index}` : undefined}
		onclick={(event) => choose(item.emoji, event.shiftKey)}
		onpointerenter={(event) => {
			if (event.pointerType === 'mouse') suggestionFocus = item.emoji.uri;
		}}
		onpointerleave={() => {
			if (suggestionFocus === item.emoji.uri) suggestionFocus = undefined;
		}}
		onfocus={(event) => {
			if (event.currentTarget.matches(':focus-visible')) suggestionFocus = item.emoji.uri;
		}}
		onblur={() => {
			if (suggestionFocus === item.emoji.uri) suggestionFocus = undefined;
		}}
		use:contextMenuTrigger={{
			onopen: (x, y) => (menu = { choice: { kind: 'custom', emoji: item.emoji }, x, y }),
		}}
	>
		<BluemojiMedia
			emoji={item.emoji}
			nameTitle={false}
			onunavailable={() => markCustomUnavailable(item.emoji.uri)}
		/>
	</button>
	{#if meaning}<span class="visually-hidden" id={`${suggestionIdPrefix}-${index}`}>{meaning}</span
		>{/if}
{/snippet}

{#if open && anchor}
	<div class="emoji-palette-portal" use:portal>
		{#if fullPickerOpen}
			<button
				class="emoji-picker-backdrop"
				aria-label={m.closeEmojiAria()}
				onclick={() => closePalette()}
			></button>
			<EmojiPicker
				{anchor}
				{unicodeEmojiOnly}
				select={choose}
				close={closePalette}
				{ariaLabel}
				{choiceAriaLabel}
				oncustomunavailable={markCustomUnavailable}
			/>
		{:else}
			<button
				class="reaction-picker-backdrop"
				aria-label={m.closeEmojiAria()}
				onclick={() => !drag.justDragged && closePalette()}
			></button>
			<div
				class="reaction-quick-picker"
				style={quickPickerStyle}
				role="dialog"
				aria-label={ariaLabel}
			>
				<PreferencesSyncNotice />
				{#if quickSearching}
					<div class="reaction-quick-results">
						{#if quickResults.length}
							<div class="reaction-quick-grid">
								{#each quickResults as item, index (reactionChoiceKey(item))}{@render quickChoice(
										item,
										'search',
										index,
									)}{/each}
							</div>
						{:else}
							<p class="reaction-quick-empty">{m.emojiUnicodeEmpty()}</p>
						{/if}
					</div>
				{:else}
					{#if suggestion && suggestion.kind !== 'unavailable'}
						<div
							class="reaction-quick-section reaction-suggest"
							aria-busy={suggestion.kind === 'loading'}
						>
							<span class="reaction-quick-label reaction-suggest-label">
								<span>{m.quickReactionSuggested()}</span>
								{#if focusedSuggestion}<span class="reaction-suggest-meaning" aria-hidden="true"
										><span class="reaction-suggest-name"
											>:{displayEmojiName(focusedSuggestion.emoji.name)}:</span
										>{#if suggestionMeaning(focusedSuggestion)}{' '}{suggestionMeaning(
												focusedSuggestion,
											)}{/if}</span
									>{/if}
							</span>
							{#if suggestion.kind === 'loading'}
								<p class="reaction-quick-loading reaction-suggest-note reaction-suggest-loading">
									<Spinner inline size="sm" decorative /><span
										>{m.quickReactionSuggestLoading()}</span
									>
								</p>
							{:else if shownSuggestions.length}
								<div class="reaction-quick-grid">
									{#each shownSuggestions as item, index (item.emoji.uri)}{@render suggestionChoice(
											item,
											index,
										)}{/each}
								</div>
							{:else}
								<p class="reaction-quick-loading reaction-suggest-note">
									{suggestion.kind === 'failed'
										? m.quickReactionSuggestFailed()
										: m.quickReactionSuggestEmpty()}
								</p>
							{/if}
						</div>
					{/if}
					{#if visibleFavorites.length}
						<div class="reaction-quick-section">
							<span class="reaction-quick-label">{m.quickReactionFavorites()}</span>
							<div class="reaction-quick-grid reaction-quick-favorites">
								{#each visibleFavorites as item, index (reactionChoiceKey(item))}{@render quickChoice(
										item,
										'favorites',
										index,
									)}{/each}
							</div>
						</div>
					{/if}
					{#if recentItems.length}
						<div class="reaction-quick-section">
							<span class="reaction-quick-label">{m.quickReactionRecent()}</span>
							<div class="reaction-quick-grid">
								{#each recentItems as item, index (reactionChoiceKey(item))}{@render quickChoice(
										item,
										'recent',
										index,
									)}{/each}
							</div>
						</div>
					{:else if quickItems.length}
						<div class="reaction-quick-section">
							<div class="reaction-quick-grid">
								{#each quickItems as item, index (reactionChoiceKey(item))}{@render quickChoice(
										item,
										'quick',
										index,
									)}{/each}
							</div>
						</div>
					{/if}
				{/if}
				{#if finePointer}
					<p class="reaction-quick-hint">
						{drag.dragging ? m.quickReactionDragHint() : m.quickReactionShiftHint()}
					</p>
				{/if}
				<!-- お気に入りタイルの説明。ドラッグできない環境でも Delete は使える。 -->
				<span class="visually-hidden" id={dragHintId}>
					{finePointer ? m.quickReactionDragHint() : ''}
					{m.emojiFavoriteRemoveKeyHint()}
				</span>
				<!--
					ドロップ先は検索 input に重ねる。行を足すとお気に入りの増減と合わせて
					高さが変わり、estimateQuickHeight とズレてポップオーバーが飛ぶ。
					ここなら常に同じ位置に出るので狙いやすくもある。
				-->
				<div class="reaction-quick-footer">
					<input
						class="reaction-quick-search"
						type="search"
						bind:value={quickQuery}
						oninput={ensureUnicodeIndex}
						placeholder={m.emojiSearchLabel()}
						aria-label={m.emojiSearchLabel()}
					/>
					{#if drag.dragging}
						{@const removing = drag.payload?.source === 'favorites'}
						{@const full = !removing && favoritesFull(favorites)}
						<div
							class="reaction-quick-dropbar"
							class:danger={removing}
							class:accept={!removing && !full}
							class:full
							class:over={drag.zone?.kind === 'bar'}
							data-emoji-drop="bar"
							aria-hidden="true"
						>
							<Icon name={removing ? 'trash' : 'emojiPlus'} size={15} />
							<span>{dropBarLabel}</span>
						</div>
					{/if}
				</div>
				<button class="reaction-show-all" onclick={() => (fullPickerOpen = true)}>
					<Icon name="emoji" size={17} />
					<span>{m.showAllReactions()}</span>
				</button>
				<span class="visually-hidden" aria-live="polite">{announcement}</span>
			</div>
		{/if}
	</div>
{/if}

{#if menu}
	<EmojiContextMenu
		label={labelOf(menu.choice)}
		x={menu.x}
		y={menu.y}
		favorite={favorites.some((item) => reactionChoiceKey(item) === reactionChoiceKey(menu!.choice))}
		canReport={canReportChoice(menu.choice)}
		muteTarget={canReportChoice(menu.choice) && menu.choice.kind === 'custom'
			? menu.choice.emoji
			: undefined}
		message={menu.message}
		onfavorite={toggleMenuFavorite}
		onreport={reportMenuEmoji}
		onclose={() => (menu = undefined)}
	/>
{/if}
{#if reportEmoji}
	<ReportDialog emoji={reportEmoji} onclose={() => (reportEmoji = undefined)} />
{/if}
