<script lang="ts">
	import { refreshChoicesOperatorHidden, withoutHiddenChoices } from '$lib/emoji/hiddenEmoji';
	import PreferencesSyncNotice from './PreferencesSyncNotice.svelte';
	import { preferences } from '$lib/preferences/preferences.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import jaI18n from 'emoji-picker-element/i18n/ja';
	import enI18n from 'emoji-picker-element/i18n/en';
	import emojiDataUrlJa from 'emoji-picker-element-data/ja/emojibase/data.json?url';
	import emojiDataUrlEn from 'emoji-picker-element-data/en/emojibase/data.json?url';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import {
		displayEmojiName,
		searchAvailableBluemoji,
		type AvailableEmojiCursor,
	} from '$lib/atproto/bluemoji';
	import { searchEmojiSuggestions, type EmojiSearchResult } from '$lib/emoji/emojiSearch';
	import type { EmojiView } from '$lib/api/types';
	import { reactionChoiceKey, type ReactionChoice } from '$lib/emoji/reactionUsage';
	import {
		addFavorite,
		isFavorite,
		loadFavorites,
		removeFavorite,
		saveFavorites,
	} from '$lib/emoji/favorites';
	import { contextMenuTrigger } from '$lib/actions/context-menu';
	import EmojiContextMenu from './EmojiContextMenu.svelte';
	import ReportDialog from './ReportDialog.svelte';
	import SortableEmojiGrid from './SortableEmojiGrid.svelte';
	import BluemojiMedia from './BluemojiMedia.svelte';
	import InfiniteScroll from './InfiniteScroll.svelte';
	import { emojiSize } from '$lib/emoji/emojiSize.svelte';

	let {
		anchor,
		select,
		close,
		showFavorites = true,
		unicodeEmojiOnly = false,
		oncustomunavailable,
		ariaLabel = m.emojiPickerAria(),
		choiceAriaLabel = (emoji: string) => m.reactWithAria({ emoji }),
	}: {
		anchor: HTMLElement;
		/** keepOpen は Shift+クリックの連続選択。呼び出し側がパレットを閉じずに続ける。 */
		select: (emoji: string | EmojiView, keepOpen?: boolean) => void;
		close: () => void;
		/** 設定画面から「お気に入りに追加する絵文字」を選ぶときは false。 */
		showFavorites?: boolean;
		unicodeEmojiOnly?: boolean;
		oncustomunavailable?: (uri: string) => void;
		ariaLabel?: string;
		choiceAriaLabel?: (emoji: string) => string;
	} = $props();
	type FavoriteItem = { id: string; choice: ReactionChoice };
	// パレットを開いた時点のお気に入りを編集対象にし、並び替えのたびに保存する。
	const pickerFavorites = () =>
		showFavorites
			? withoutHiddenChoices(
					loadFavorites().filter((choice) => !unicodeEmojiOnly || choice.kind === 'unicode'),
				).map((choice) => ({ id: reactionChoiceKey(choice), choice }))
			: [];
	const initialFavorites = pickerFavorites();
	let favorites = $state<FavoriteItem[]>(initialFavorites);
	$effect(() => {
		preferences.cacheVersion;
		$session?.did;
		favorites = pickerFavorites();
	});
	let host: HTMLDivElement;
	let unicodeHost = $state<HTMLDivElement>();
	let positionStyle = $state('');
	let positioned = $state(false);
	let tab = $state<'favorites' | 'unicode' | 'custom'>(
		initialFavorites.length ? 'favorites' : 'unicode',
	);
	let query = $state('');
	let customEmojis = $state<EmojiView[]>([]);
	let customLoading = $state(false);
	let customError = $state(false);
	let customCursor = $state<AvailableEmojiCursor>();
	let customLoadingMore = $state(false);
	let customMoreError = $state(false);
	let customRequestId = 0;
	let unicodeInput = $state<HTMLInputElement>();
	let results = $state<EmojiSearchResult>({ custom: [], unicode: [] });
	let resultsLoading = $state(false);
	let resultsError = $state(false);
	let resultsRequestId = 0;
	/** Web Component のクリック直前に控えた Shift 状態（連続選択の判定用）。 */
	let pickerShift = false;

	// 検索欄は Unicode とカスタムのタブで共有し、語があればどちらのタブでも同じ結果を出す。
	const searching = $derived(query.trim().length > 0);
	const resultsEmpty = $derived(!results.custom.length && !results.unicode.length);
	const returnTo = $derived(encodeURIComponent(`${page.url.pathname}${page.url.search}`));
	const addCustomHref = $derived(`/emoji?returnTo=${returnTo}`);
	const favoritesSettingsHref = $derived(`/emoji?returnTo=${returnTo}#favorites`);

	// EMOJI-06: 絵文字の右クリック／長押しメニューと、そこから開く通報。
	let menu = $state<{ emoji: string | EmojiView; x: number; y: number; message?: string }>();
	let reportEmoji = $state<EmojiView>();
	const menuLabel = (emoji: string | EmojiView) =>
		typeof emoji === 'string' ? emoji : displayEmojiName(emoji.name);
	const openMenu = (emoji: string | EmojiView) => ({
		onopen: (x: number, y: number) => (menu = { emoji, x, y }),
	});

	function toggleMenuFavorite() {
		if (!menu) return;
		const current = loadFavorites();
		if (isFavorite(current, menu.emoji)) {
			removeFavorite(current, reactionChoiceKey(toMenuChoice(menu.emoji)));
		} else {
			// 満杯なら元の配列が返る。既存のお気に入りは落とさず、追加できないことを示す。
			if (addFavorite(current, menu.emoji) === current) {
				menu = { ...menu, message: m.emojiFavoritesFull() };
				return;
			}
		}
		favorites = pickerFavorites();
		menu = undefined;
	}
	const toMenuChoice = (emoji: string | EmojiView): ReactionChoice =>
		typeof emoji === 'string' ? { kind: 'unicode', emoji } : { kind: 'custom', emoji };

	function persistFavorites(items: FavoriteItem[]) {
		// 表示していないお気に入り（Unicode限定の場面やミュートした絵文字）は位置ごと残す。
		const ordered = items.map((item) => item.choice);
		const keys = new Set(items.map((item) => item.id));
		let index = 0;
		saveFavorites(
			loadFavorites().map((choice) =>
				keys.has(reactionChoiceKey(choice)) ? ordered[index++] : choice,
			),
		);
	}

	const VIEWPORT_MARGIN = 16;
	const ANCHOR_GAP = 8;
	const DESKTOP_BREAKPOINT = 768;
	const PICKER_WIDTH = 352;
	const PICKER_HEIGHT = 440;
	// emoji-picker-element の既定（--emoji-size 1.375rem、--emoji-padding 0.5rem、8列）と、
	// スマホ幅の components.css の --emoji-size 1.5rem。
	const DESKTOP_UNICODE_EMOJI = 22;
	const MOBILE_UNICODE_EMOJI = 24;
	const UNICODE_EMOJI_PADDING = 16;
	const UNICODE_MAX_COLUMNS = 8;
	const MOBILE_INSET = 8;
	let picker: HTMLElement | undefined;
	let unicodeWidth: { width: number; emoji: number } | undefined;

	/**
	 * Unicode タブは shadow DOM の中なので、列数は --num-columns でしか変えられない。
	 * 小は既定の8列のまま触らない。中・大は幅に入る列数へ減らす（EMOJI-08）。
	 */
	function syncUnicodeColumns(width: number, emoji: number) {
		unicodeWidth = { width, emoji };
		if (!picker) return;
		const scale = emojiSize.pickScale;
		if (scale === 1) {
			picker.style.removeProperty('--num-columns');
			return;
		}
		// 左右の枠線とスクロールバーの分を除く。
		const usable = width - 2 - 16;
		const columns = Math.floor(usable / (emoji * scale + UNICODE_EMOJI_PADDING));
		picker.style.setProperty(
			'--num-columns',
			String(Math.max(3, Math.min(UNICODE_MAX_COLUMNS, columns))),
		);
	}

	// 打鍵ごとに叩かないよう少し待つ。
	const SEARCH_DEBOUNCE_MS = 250;
	// 検索: 名前と意味で探し、カスタム絵文字を Unicode 絵文字より上に並べる。
	$effect(() => {
		const q = query.trim();
		const onlyUnicode = unicodeEmojiOnly;
		if (tab === 'favorites' || !q) return;
		const requestId = ++resultsRequestId;
		const controller = new AbortController();
		resultsLoading = true;
		const timer = setTimeout(async () => {
			try {
				const result = await searchEmojiSuggestions({
					q,
					limit: 60,
					includeUnicode: true,
					unicodeEmojiOnly: onlyUnicode,
					locale: i18n.locale,
					signal: controller.signal,
				});
				if (requestId !== resultsRequestId) return;
				results = result;
				resultsError = false;
			} catch {
				if (requestId === resultsRequestId && !controller.signal.aborted) resultsError = true;
			} finally {
				if (requestId === resultsRequestId) resultsLoading = false;
			}
		}, SEARCH_DEBOUNCE_MS);
		return () => {
			controller.abort();
			clearTimeout(timer);
		};
	});

	// 一覧: 検索語が無いときのカスタムタブ。本人分はPDSキャッシュ、他ユーザー分はAppView。
	$effect(() => {
		if (unicodeEmojiOnly || tab !== 'custom' || searching) return;
		const requestId = ++customRequestId;
		let cancelled = false;
		customLoading = true;
		customLoadingMore = false;
		customCursor = undefined;
		customMoreError = false;
		const timer = setTimeout(async () => {
			try {
				const result = await searchAvailableBluemoji({ limit: 60 });
				if (!cancelled && requestId === customRequestId) {
					customEmojis = result.emojis;
					customCursor = result.cursor;
					customError = false;
				}
			} catch {
				if (!cancelled && requestId === customRequestId) customError = true;
			} finally {
				if (!cancelled && requestId === customRequestId) customLoading = false;
			}
		}, SEARCH_DEBOUNCE_MS);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	});

	async function loadMoreCustom() {
		const cursor = customCursor;
		if (!cursor || customLoadingMore) return;
		const requestId = customRequestId;
		customLoadingMore = true;
		customMoreError = false;
		try {
			const result = await searchAvailableBluemoji({ limit: 60, cursor });
			if (requestId !== customRequestId) return;
			const known = new Set(customEmojis.map((emoji) => emoji.uri));
			customEmojis = [...customEmojis, ...result.emojis.filter((emoji) => !known.has(emoji.uri))];
			customCursor = result.cursor;
		} catch {
			if (requestId === customRequestId) customMoreError = true;
		} finally {
			if (requestId === customRequestId) customLoadingMore = false;
		}
	}

	onMount(() => {
		if (showFavorites && !unicodeEmojiOnly) refreshChoicesOperatorHidden(loadFavorites());
		let disposed = false;
		let positionFrame: number | undefined;

		const updatePosition = () => {
			positionFrame = undefined;
			const scale = emojiSize.pickScale;
			if (window.innerWidth < DESKTOP_BREAKPOINT) {
				syncUnicodeColumns(window.innerWidth - MOBILE_INSET * 2, MOBILE_UNICODE_EMOJI);
				positionStyle = '';
				positioned = true;
				return;
			}

			const anchorRect = anchor.getBoundingClientRect();
			const pickerHeight = PICKER_HEIGHT * scale;
			const width = Math.min(PICKER_WIDTH * scale, window.innerWidth - VIEWPORT_MARGIN * 2);
			syncUnicodeColumns(width, DESKTOP_UNICODE_EMOJI);
			const belowTop = anchorRect.bottom + ANCHOR_GAP;
			const belowSpace = window.innerHeight - VIEWPORT_MARGIN - belowTop;
			const aboveSpace = anchorRect.top - ANCHOR_GAP - VIEWPORT_MARGIN;
			const openBelow = belowSpace >= pickerHeight || belowSpace >= aboveSpace;
			const height = Math.min(pickerHeight, Math.max(0, openBelow ? belowSpace : aboveSpace));
			const preferredLeft = anchorRect.right - width;
			const left = Math.min(
				Math.max(VIEWPORT_MARGIN, preferredLeft),
				window.innerWidth - VIEWPORT_MARGIN - width,
			);
			const top = openBelow ? belowTop : anchorRect.top - ANCHOR_GAP - height;

			positionStyle = `top: ${top}px; left: ${left}px; width: ${width}px; height: ${height}px;`;
			positioned = true;
		};
		const schedulePositionUpdate = () => {
			if (positionFrame !== undefined) return;
			positionFrame = requestAnimationFrame(updatePosition);
		};

		const handleKeydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') close();
		};
		const handlePointerDown = (event: PointerEvent) => {
			if (!host.contains(event.target as Node)) close();
		};
		// Web Component 側は shadow DOM 内で stopPropagation するので、修飾キーは
		// capture フェーズ（shadow の委譲ハンドラより先に走る）で控えておく。
		const rememberShift = (event: Event) => {
			pickerShift = (event as MouseEvent | KeyboardEvent).shiftKey;
		};
		unicodeHost?.addEventListener('click', rememberShift, true);
		unicodeHost?.addEventListener('keydown', rememberShift, true);

		window.addEventListener('keydown', handleKeydown);
		window.addEventListener('pointerdown', handlePointerDown);
		window.addEventListener('resize', schedulePositionUpdate);
		window.addEventListener('scroll', schedulePositionUpdate, true);
		updatePosition();
		void import('emoji-picker-element').then(({ Picker }) => {
			if (disposed || !unicodeHost) return;
			const locale = i18n.locale;
			picker = new Picker({
				locale,
				dataSource: locale === 'ja' ? emojiDataUrlJa : emojiDataUrlEn,
				i18n: {
					...(locale === 'ja' ? jaI18n : enI18n),
					favoritesLabel: m.emojiFavoritesLabel(),
					searchLabel: m.emojiSearchLabel(),
				},
			});
			// emoji-click は shadow DOM 内から修飾キー無しで、しかも IndexedDB を待った後に
			// 非同期発火する。Shift の連続選択を判定するため、クリックと同じタスクで来る
			// emoji-click-sync を優先して使い、Shift 状態はそこで確定させる。
			let syncSeen = false;
			picker.addEventListener('emoji-click-sync', (event) => {
				syncSeen = true;
				const keepOpen = pickerShift;
				void (event as unknown as { detail: Promise<{ unicode?: string }> }).detail
					.then((detail) => {
						if (detail.unicode) select(detail.unicode, keepOpen);
					})
					.catch(() => undefined);
			});
			// emoji-click-sync が来ない版へのフォールバック。こちらは非同期なので
			// 連打すると Shift 状態を取り違えうるが、選択自体は必ず成立させる。
			picker.addEventListener('emoji-click', (event) => {
				if (syncSeen) return;
				const emoji = (event as CustomEvent<{ unicode?: string }>).detail.unicode;
				if (emoji) select(emoji, pickerShift);
			});
			unicodeHost.append(picker);
			if (unicodeWidth) syncUnicodeColumns(unicodeWidth.width, unicodeWidth.emoji);
			// 検索と頻出履歴は Nagi 側で Unicode・カスタム共通に扱うため内蔵UIを隠す。
			const hideSearchRow = document.createElement('style');
			hideSearchRow.textContent = '.search-row, .favorites { display: none; }';
			picker.shadowRoot?.append(hideSearchRow);
			if (tab === 'unicode') requestAnimationFrame(() => unicodeInput?.focus());
		});

		return () => {
			disposed = true;
			if (positionFrame !== undefined) cancelAnimationFrame(positionFrame);
			unicodeHost?.removeEventListener('click', rememberShift, true);
			unicodeHost?.removeEventListener('keydown', rememberShift, true);
			window.removeEventListener('keydown', handleKeydown);
			window.removeEventListener('pointerdown', handlePointerDown);
			window.removeEventListener('resize', schedulePositionUpdate);
			window.removeEventListener('scroll', schedulePositionUpdate, true);
			picker?.remove();
		};
	});
</script>

<div
	bind:this={host}
	class="emoji-picker"
	class:positioned
	style={positionStyle}
	role="dialog"
	aria-label={ariaLabel}
>
	<div class="emoji-tabs" role="tablist">
		{#if showFavorites}
			<button
				role="tab"
				aria-selected={tab === 'favorites'}
				class:active={tab === 'favorites'}
				onclick={() => (tab = 'favorites')}>{m.emojiTabFavorites()}</button
			>
		{/if}
		<button
			role="tab"
			aria-selected={tab === 'unicode'}
			class:active={tab === 'unicode'}
			onclick={() => (tab = 'unicode')}>{m.emojiTabUnicode()}</button
		>
		{#if !unicodeEmojiOnly}
			<button
				role="tab"
				aria-selected={tab === 'custom'}
				class:active={tab === 'custom'}
				onclick={() => (tab = 'custom')}>{m.emojiTabCustom()}</button
			>
		{/if}
	</div>
	{#if tab === 'favorites'}
		<div class="emoji-panel emoji-favorites">
			<PreferencesSyncNotice />
			{#if favorites.length}
				<SortableEmojiGrid
					bind:items={favorites}
					onselect={(item, event) => select(item.choice.emoji, event.shiftKey)}
					onreorder={persistFavorites}
				>
					{#snippet children(item)}
						<span class="emoji-menu-target" use:contextMenuTrigger={openMenu(item.choice.emoji)}>
							{#if item.choice.kind === 'custom'}
								<BluemojiMedia
									emoji={item.choice.emoji}
									onunavailable={() =>
										item.choice.kind === 'custom' && oncustomunavailable?.(item.choice.emoji.uri)}
								/>
							{:else}
								{item.choice.emoji}
							{/if}
						</span>
					{/snippet}
				</SortableEmojiGrid>
			{:else}
				<p class="emoji-custom-empty">
					{$session && !preferences.synced
						? m.emojiFavoritesUnconfirmed()
						: m.emojiFavoritesEmpty()}
				</p>
			{/if}
			<a class="emoji-custom-add" href={favoritesSettingsHref}>{m.emojiFavoriteAdd()}</a>
		</div>
	{/if}
	{#snippet searchResults()}
		<div class="emoji-unicode-results">
			{#if resultsError}
				<p class="emoji-custom-empty">{m.emojiSearchFailed()}</p>
			{:else if resultsLoading && resultsEmpty}
				<Spinner />
			{:else if resultsEmpty}
				<p class="emoji-custom-empty">{m.emojiUnicodeEmpty()}</p>
			{:else}
				<!-- カスタム絵文字を常に先に並べる。それぞれの中は名前の一致 → 意味の近さの順。 -->
				<div class="emoji-custom-grid">
					{#each results.custom as emoji (emoji.uri)}
						<button
							class="emoji-custom-item"
							title={displayEmojiName(emoji.name)}
							aria-label={choiceAriaLabel(displayEmojiName(emoji.name))}
							onclick={(event) => select(emoji, event.shiftKey)}
							use:contextMenuTrigger={openMenu(emoji)}
						>
							<BluemojiMedia {emoji} />
						</button>
					{/each}
					{#each results.unicode as emoji (emoji.emoji)}
						<button
							class="emoji-custom-item emoji-unicode-item"
							title={emoji.label}
							aria-label={choiceAriaLabel(emoji.label)}
							onclick={(event) => select(emoji.emoji, event.shiftKey)}
							use:contextMenuTrigger={openMenu(emoji.emoji)}
						>
							{emoji.emoji}
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/snippet}
	<div class="emoji-panel emoji-unicode" hidden={tab !== 'unicode'}>
		<input
			class="emoji-search"
			type="search"
			bind:this={unicodeInput}
			bind:value={query}
			placeholder={m.emojiSearchLabel()}
			aria-label={m.emojiSearchLabel()}
		/>
		<div class="emoji-unicode-host" bind:this={unicodeHost} hidden={searching}></div>
		{#if searching && tab === 'unicode'}
			{@render searchResults()}
		{/if}
	</div>
	{#if tab === 'custom'}
		<div class="emoji-panel emoji-custom">
			<input
				class="emoji-search"
				type="search"
				bind:value={query}
				placeholder={m.emojiSearchLabel()}
				aria-label={m.emojiSearchLabel()}
			/>
			{#if searching}
				{@render searchResults()}
			{:else if customError}
				<p class="emoji-custom-empty">{m.emojiSearchFailed()}</p>
			{:else if customLoading && !customEmojis.length}
				<Spinner />
			{:else if !customEmojis.length}
				<p class="emoji-custom-empty">{m.emojiCustomEmpty()}</p>
			{:else}
				<div class="emoji-custom-grid">
					{#each customEmojis as emoji (emoji.uri)}
						<button
							class="emoji-custom-item"
							title={displayEmojiName(emoji.name)}
							aria-label={choiceAriaLabel(displayEmojiName(emoji.name))}
							onclick={(event) => select(emoji, event.shiftKey)}
							use:contextMenuTrigger={openMenu(emoji)}
						>
							<BluemojiMedia {emoji} />
						</button>
					{/each}
					<InfiniteScroll
						hasMore={Boolean(customCursor)}
						loading={customLoadingMore}
						error={customMoreError ? m.emojiSearchFailed() : ''}
						onload={loadMoreCustom}
					/>
				</div>
			{/if}
			<a class="emoji-custom-add" href={addCustomHref}>{m.emojiAddCustom()}</a>
		</div>
	{/if}
</div>

{#if menu}
	<EmojiContextMenu
		label={menuLabel(menu.emoji)}
		x={menu.x}
		y={menu.y}
		favorite={isFavorite(loadFavorites(), menu.emoji)}
		canReport={Boolean($session) &&
			typeof menu.emoji !== 'string' &&
			menu.emoji.did !== $session?.did}
		muteTarget={$session && typeof menu.emoji !== 'string' && menu.emoji.did !== $session.did
			? menu.emoji
			: undefined}
		message={menu.message}
		onfavorite={toggleMenuFavorite}
		onreport={() => {
			if (menu && typeof menu.emoji !== 'string') reportEmoji = menu.emoji;
			menu = undefined;
		}}
		onclose={() => (menu = undefined)}
	/>
{/if}
{#if reportEmoji}
	<ReportDialog emoji={reportEmoji} onclose={() => (reportEmoji = undefined)} />
{/if}
