<script lang="ts">
	import { searchActors, searchTags } from '$lib/api/appview';
	import { createTypeaheadSearch } from '$lib/api/useTypeaheadSearch.svelte';
	import type { ActorView, EmojiView, TagSuggestionView } from '$lib/api/types';
	import type { EmojiSelection, MentionSelection } from '$lib/atproto/facets';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { portal } from '$lib/actions/portal';
	import ActorSuggestionList from './ActorSuggestionList.svelte';
	import EmojiSuggestionList from './EmojiSuggestionList.svelte';
	import TagSuggestionList from './TagSuggestionList.svelte';
	import type { MarkdownFormat } from './MarkdownPalette.svelte';
	import { searchEmojiSuggestions, type EmojiSuggestion } from '$lib/emoji/emojiSearch';
	import {
		detectComposerSuggestionToken,
		replaceEmojiSuggestion,
		type ComposerSuggestionToken,
	} from '$lib/post/composer-suggestion';
	import { normalizeTag } from '$lib/tags';
	import { onMount } from 'svelte';
	import { Annotation, Compartment, EditorState, Transaction } from '@codemirror/state';
	import { EditorView, keymap, placeholder as placeholderExtension } from '@codemirror/view';
	import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
	import { composerDecorations, refreshDecorations } from './composer-decorations';
	import {
		composerEmbeds,
		setComposerEmbeds,
		usesPlainTextarea,
		type ComposerEmbeds,
	} from './composer-embeds';
	import { textareaCaretRect } from './textarea-caret';
	import {
		composerReferences,
		createReferenceMemory,
		referencesOf,
		setReferences,
		syncReferences,
	} from './composer-references';
	import {
		applyContentWarning as wrapContentWarning,
		remapContentWarningSelection,
	} from '$lib/atproto/contentWarning';

	let {
		value = $bindable(''),
		mentions = $bindable<MentionSelection[]>([]),
		emojis = $bindable<EmojiSelection[]>([]),
		mentionSuggestionsEnabled = true,
		unicodeEmojiOnly = false,
		id,
		placeholder,
		ariaLabel,
		disabled = false,
		onsubmit,
		onpaste,
		ontextinput,
		oncompositionchange,
		onselectionchange,
		embeds,
	}: {
		value?: string;
		mentions?: MentionSelection[];
		emojis?: EmojiSelection[];
		mentionSuggestionsEnabled?: boolean;
		unicodeEmojiOnly?: boolean;
		id?: string;
		placeholder?: string;
		ariaLabel?: string;
		disabled?: boolean;
		onsubmit?: () => void;
		onpaste?: (event: ClipboardEvent) => void;
		ontextinput?: (event: InputEvent) => void;
		oncompositionchange?: (composing: boolean) => void;
		onselectionchange?: (selected: boolean) => void;
		/** 記事本文で、URL 行・画像行の下に重ねて見せるリンクカードと画像。 */
		embeds?: ComposerEmbeds;
	} = $props();

	/**
	 * Android では素の textarea で入力させる。Galaxy（Samsung キーボード）では CodeMirror
	 * （contenteditable）にキーボードが出ない・入力するとタブごと落ちることがあり、
	 * codemirror.net 本体でも再現する。機種は UA から判別できないので Android 全体を対象にする。
	 * 記法のその場装飾はなくなるが、候補・装飾ボタン・CW などの操作は同じ関数を通す。
	 */
	const plainTextarea = usesPlainTextarea();

	let host = $state<HTMLDivElement>();
	let textarea = $state<HTMLTextAreaElement>();
	let view: EditorView | undefined;
	const textareaReferences = createReferenceMemory();
	/** 選択範囲をこのコンポーネントが自分で付け替える変更。差分からの付け替えを二重にしない。 */
	const managed = Annotation.define<boolean>();
	const editable = new Compartment();
	const attributes = new Compartment();
	const placeholderText = new Compartment();
	// Composer は最初の1文字を即時検索し、連続入力だけ短くまとめる。
	const suggest = createTypeaheadSearch<ActorView>(
		(query, signal) => searchActors(query, 10, undefined, signal).then((result) => result.actors),
		{
			debounceMs: 80,
			leading: true,
			matches: (actor, query) =>
				actor.handle.toLowerCase().includes(query) ||
				(actor.displayName?.toLowerCase().includes(query) ?? false),
		},
	);
	const EMOJI_SUGGESTION_CUSTOM_LIMIT = 10;
	const EMOJI_SUGGESTION_UNICODE_LIMIT = 5;
	// 名前と意味で探し、カスタム絵文字の後ろに Unicode 絵文字を続ける。
	// 意味で当たった候補は名前に検索語を含まないので、応答待ちの絞り込み（matches）は使わない
	// （使うと打鍵のたびに候補が消える）。前回の候補を出したまま応答を待つ。
	const emojiSuggest = createTypeaheadSearch<EmojiSuggestion>(
		(query, signal) =>
			searchEmojiSuggestions({
				q: query,
				limit: EMOJI_SUGGESTION_CUSTOM_LIMIT,
				includeUnicode: true,
				unicodeEmojiOnly,
				locale: i18n.locale,
				signal,
			}).then((result) => [
				...result.custom.map((emoji) => ({ kind: 'custom' as const, emoji })),
				...result.unicode
					.slice(0, EMOJI_SUGGESTION_UNICODE_LIMIT)
					.map((emoji) => ({ kind: 'unicode' as const, ...emoji })),
			]),
		{ debounceMs: 80, leading: true },
	);
	const tagSuggest = createTypeaheadSearch<TagSuggestionView>(
		(query, signal) => searchTags(query, 10, signal).then((result) => result.tags ?? []),
		{
			debounceMs: 80,
			leading: true,
			matches: (tag, query) => tag.tag.startsWith(query),
		},
	);
	let activeIndex = $state(0);
	let suggestionLayer = $state<HTMLDivElement>();
	let suggestionStyle = $state('');
	let suggestionPositioned = $state(false);
	let token = $state<ComposerSuggestionToken>();
	// いま候補を出している方（トークンの種類で決まる）。件数・確定はこれ経由で扱う。
	let activeSuggest = $derived(
		token?.kind === 'tag' ? tagSuggest : token?.kind === 'emoji' ? emojiSuggest : suggest,
	);

	const selectionStart = () =>
		view?.state.selection.main.from ?? textarea?.selectionStart ?? value.length;
	const selectionEnd = () =>
		view?.state.selection.main.to ?? textarea?.selectionEnd ?? value.length;
	const focusEditor = () => requestAnimationFrame(() => (view ?? textarea)?.focus());

	/**
	 * 本文を next に置き換え、選択範囲を [anchor, head] にする。変わった区間だけを差し替えるので、
	 * 取り消し（Undo）の単位とキャレット位置が自然に保たれる。
	 * mentions と emojis は、呼ぶ前に next の位置へ直しておく。
	 */
	function setText(next: string, anchor?: number, head = anchor) {
		if (textarea) {
			value = next;
			// 選択位置を付け直すため、描画の反映を待たずに中身を差し替える。
			textarea.value = next;
			if (anchor !== undefined)
				textarea.setSelectionRange(
					Math.min(anchor, head!, next.length),
					Math.min(Math.max(anchor, head!), next.length),
					head! < anchor ? 'backward' : 'forward',
				);
			return;
		}
		if (!view) return;
		const previous = view.state.doc.toString();
		let prefix = 0;
		while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix])
			prefix++;
		let suffix = 0;
		while (
			suffix < previous.length - prefix &&
			suffix < next.length - prefix &&
			previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
		)
			suffix++;
		view.dispatch({
			changes:
				previous === next
					? undefined
					: {
							from: prefix,
							to: previous.length - suffix,
							insert: next.slice(prefix, next.length - suffix),
						},
			effects: setReferences.of({ mentions, emojis }),
			selection:
				anchor === undefined
					? undefined
					: { anchor: Math.min(anchor, next.length), head: Math.min(head!, next.length) },
			annotations: [managed.of(true), Transaction.addToHistory.of(previous !== next)],
		});
	}

	/** 利用者の入力を、呼び出し側が見ている InputEvent の形へ直す（下書きアシストの判定用）。 */
	function inputEventFor(transactions: readonly Transaction[], composing: boolean) {
		const typed = transactions.filter((transaction) => transaction.docChanged);
		if (!typed.length || typed.every((transaction) => transaction.annotation(managed))) return;
		const deleting = typed.some((transaction) => transaction.isUserEvent('delete'));
		const composed = typed.some((transaction) => transaction.isUserEvent('input.type.compose'));
		return new InputEvent('input', {
			inputType: deleting
				? 'deleteContentBackward'
				: composed
					? 'insertCompositionText'
					: 'insertText',
			isComposing: composing,
		});
	}

	onMount(() => {
		if (!host) return;
		view = new EditorView({
			parent: host,
			state: EditorState.create({
				doc: value,
				extensions: [
					history(),
					composerReferences({ mentions, emojis }),
					// CodeMirror は更新のたびに外枠の class を組み直すので、属性として渡す
					EditorView.editorAttributes.of({ class: 'composer-input' }),
					EditorView.lineWrapping,
					composerDecorations(() => ({ mentions, emojis })),
					composerEmbeds,
					placeholderText.of(placeholder ? placeholderExtension(placeholder) : []),
					editable.of([EditorView.editable.of(!disabled), EditorState.readOnly.of(disabled)]),
					attributes.of(EditorView.contentAttributes.of(contentAttributes())),
					keymap.of([
						{ key: 'ArrowDown', run: () => moveSuggestion(1) },
						{ key: 'ArrowUp', run: () => moveSuggestion(-1) },
						{ key: 'Enter', run: (target) => chooseActive() || continueList(target) },
						{ key: 'Tab', run: chooseActive },
						{ key: 'Escape', run: closeSuggestions },
						// Ctrl/Cmd+Enter は投稿送信。候補の Enter 確定より後に判定する。
						{
							key: 'Mod-Enter',
							run: () => {
								onsubmit?.();
								return true;
							},
						},
						{ key: 'Mod-b', run: () => runFormat('bold') },
						{ key: 'Mod-i', run: () => runFormat('italic') },
						{ key: 'Mod-Shift-s', run: () => runFormat('strike') },
						...historyKeymap,
						...defaultKeymap,
					]),
					EditorView.domEventHandlers({
						paste: (event) => {
							onpaste?.(event);
							// 引用や画像として引き取られた貼り付けは本文へ入れない
							return event.defaultPrevented;
						},
						compositionstart: () => oncompositionchange?.(true),
						compositionend: () => oncompositionchange?.(false),
						blur: () => {
							setTimeout(close, 150);
						},
					}),
					EditorView.updateListener.of((update) => {
						if (update.docChanged) {
							if (!update.transactions.some((transaction) => transaction.annotation(managed)))
								({ mentions, emojis } = referencesOf(update.state));
							value = update.state.doc.toString();
							const event = inputEventFor(update.transactions, update.view.composing);
							if (event) ontextinput?.(event);
						}
						if (update.docChanged || update.selectionSet) {
							// 候補の確定や装飾ボタンによる変更では、候補を開き直さない
							if (update.transactions.some((transaction) => transaction.annotation(managed)))
								onselectionchange?.(!update.state.selection.main.empty);
							else detectToken();
						}
					}),
				],
			}),
		});
		return () => {
			view?.destroy();
			view = undefined;
		};
	});

	function contentAttributes() {
		return {
			...(id ? { id } : {}),
			...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
			// 投稿の本文と同じく、日本語の文節で折り返す（word-break: auto-phrase）
			lang: document.documentElement.lang || 'ja',
		};
	}

	// 外から本文が差し替わったとき（投稿後のクリア、下書きの読み込みなど）に取り込む。
	$effect(() => {
		const next = value;
		if (view && next !== view.state.doc.toString()) setText(next, next.length);
	});

	$effect(() => {
		// 呼び出し側は中身が変わるたびに新しいオブジェクトを渡す（$derived で組み立てる）。
		const next = embeds;
		view?.dispatch({ effects: setComposerEmbeds.of(next) });
	});

	// メンション等の選択範囲が変わったら、エディタの参照をそろえてリンク色の装飾を付け直す。
	$effect(() => {
		const references = { mentions, emojis };
		view?.dispatch(syncReferences(references), { effects: refreshDecorations.of(null) });
	});

	$effect(() => {
		const locked = disabled;
		view?.dispatch({
			effects: editable.reconfigure([
				EditorView.editable.of(!locked),
				EditorState.readOnly.of(locked),
			]),
		});
	});

	$effect(() => {
		const text = placeholder;
		view?.dispatch({
			effects: placeholderText.reconfigure(text ? placeholderExtension(text) : []),
		});
	});

	$effect(() => {
		void [id, ariaLabel];
		view?.dispatch({
			effects: attributes.reconfigure(EditorView.contentAttributes.of(contentAttributes())),
		});
	});

	/** キャレットの画面座標。レイアウト前などで測れないときは入力欄の左上を使う。 */
	function caretRect() {
		const coords = view?.coordsAtPos(view.state.selection.main.head);
		if (coords) return { left: coords.left, top: coords.top, bottom: coords.bottom };
		if (textarea) return textareaCaretRect(textarea, textarea.selectionEnd);
		const rect = (view?.dom ?? host)!.getBoundingClientRect();
		return { left: rect.left, top: rect.top, bottom: rect.top + 27 };
	}

	function shiftedSelections<T extends { start: number; end: number }>(
		selections: T[],
		prefix: number,
		oldEnd: number,
		delta: number,
	): T[] {
		return selections.flatMap((selection) => {
			if (selection.end <= prefix) return [selection];
			if (selection.start >= oldEnd)
				return [{ ...selection, start: selection.start + delta, end: selection.end + delta }];
			return [];
		});
	}

	function updateSelectionRanges(previous: string, next: string) {
		let prefix = 0;
		while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix])
			prefix++;
		let suffix = 0;
		while (
			suffix < previous.length - prefix &&
			suffix < next.length - prefix &&
			previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
		)
			suffix++;
		const oldEnd = previous.length - suffix;
		const delta = next.length - previous.length;
		mentions = shiftedSelections(mentions, prefix, oldEnd, delta);
		emojis = shiftedSelections(emojis, prefix, oldEnd, delta);
	}

	function close() {
		token = undefined;
		suggestionPositioned = false;
		suggest.reset();
		tagSuggest.reset();
		emojiSuggest.reset();
		activeIndex = 0;
	}

	$effect(() => {
		if (!token || !suggestionLayer) return;
		const layer = suggestionLayer;
		let frame: number | undefined;
		const updatePosition = () => {
			frame = undefined;
			const rect = (view?.dom ?? textarea ?? host)!.getBoundingClientRect();
			const caret = caretRect();
			const margin = 12;
			const gap = 4;
			const width = Math.min(360, rect.width, Math.max(0, window.innerWidth - margin * 2));
			const belowSpace = window.innerHeight - margin - caret.bottom - gap;
			const aboveSpace = caret.top - gap - margin;
			const openBelow = belowSpace >= 280 || belowSpace >= aboveSpace;
			const maxHeight = Math.max(0, Math.min(280, openBelow ? belowSpace : aboveSpace));
			const height = Math.min(layer.offsetHeight, maxHeight);
			const left = Math.min(
				Math.max(margin, caret.left),
				Math.max(margin, window.innerWidth - margin - width),
			);
			const top = openBelow ? caret.bottom + gap : Math.max(margin, caret.top - gap - height);
			suggestionStyle = `left:${left}px;top:${top}px;width:${width}px;--suggestion-max-height:${maxHeight}px;`;
			suggestionPositioned = true;
		};
		const schedule = () => {
			if (frame !== undefined) return;
			frame = requestAnimationFrame(updatePosition);
		};
		const resizeObserver = new ResizeObserver(schedule);
		resizeObserver.observe(layer);
		window.addEventListener('resize', schedule);
		window.addEventListener('scroll', schedule, true);
		updatePosition();
		return () => {
			if (frame !== undefined) cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			window.removeEventListener('resize', schedule);
			window.removeEventListener('scroll', schedule, true);
		};
	});

	function detectToken() {
		onselectionchange?.(selectionStart() !== selectionEnd());
		const caret = view?.state.selection.main.head ?? selectionEnd();
		const next = detectComposerSuggestionToken(view?.state.doc.toString() ?? value, caret, {
			mentions: mentionSuggestionsEnabled,
		});
		if (next?.kind === 'mention') {
			token = next;
			tagSuggest.reset();
			emojiSuggest.reset();
			suggest.search(next.query, () => (activeIndex = 0));
			return;
		}
		if (next?.kind === 'tag') {
			token = next;
			suggest.reset();
			emojiSuggest.reset();
			tagSuggest.search(normalizeTag(next.query), () => (activeIndex = 0));
			return;
		}
		if (next?.kind === 'emoji') {
			token = next;
			suggest.reset();
			tagSuggest.reset();
			emojiSuggest.search(next.query, () => (activeIndex = 0));
			return;
		}
		close();
	}

	function handleInput(event: Event) {
		const next = (event.currentTarget as HTMLTextAreaElement).value;
		const { inputType } = event as InputEvent;
		textareaReferences.remember(value, { mentions, emojis });
		const restored =
			inputType === 'historyUndo' || inputType === 'historyRedo'
				? textareaReferences.recall(next)
				: undefined;
		if (restored) ({ mentions, emojis } = restored);
		else updateSelectionRanges(value, next);
		value = next;
		ontextinput?.(event as InputEvent);
		detectToken();
	}

	type Insertion = { at: number; text: string };

	function insertText(insertions: Insertion[], selectionStart: number, selectionEnd: number) {
		const ordered = [...insertions].sort((a, b) => b.at - a.at);
		let next = value;
		for (const insertion of ordered) {
			next = `${next.slice(0, insertion.at)}${insertion.text}${next.slice(insertion.at)}`;
		}
		const shiftForInsertions = <T extends { start: number; end: number }>(selections: T[]): T[] =>
			selections.flatMap((selection) => {
				if (
					insertions.some(
						(insertion) => insertion.at > selection.start && insertion.at < selection.end,
					)
				)
					return [];
				const startShift = insertions.reduce(
					(total, insertion) =>
						total + (insertion.at <= selection.start ? insertion.text.length : 0),
					0,
				);
				const endShift = insertions.reduce(
					(total, insertion) => total + (insertion.at < selection.end ? insertion.text.length : 0),
					0,
				);
				return [
					{
						...selection,
						start: selection.start + startShift,
						end: selection.end + endShift,
					},
				];
			});
		mentions = shiftForInsertions(mentions);
		emojis = shiftForInsertions(emojis);
		setText(next, selectionStart, selectionEnd);
		close();
		focusEditor();
	}

	function applyInlineFormat(prefix: string, suffix: string, placeholder: string) {
		const start = selectionStart();
		const end = selectionEnd();
		if (start === end) {
			insertText(
				[{ at: start, text: `${prefix}${placeholder}${suffix}` }],
				start + prefix.length,
				start + prefix.length + placeholder.length,
			);
			return;
		}
		insertText(
			[
				{ at: start, text: prefix },
				{ at: end, text: suffix },
			],
			start + prefix.length,
			end + prefix.length,
		);
	}

	function applyLineFormat(format: MarkdownFormat) {
		const start = selectionStart();
		const end = selectionEnd();
		const firstLineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
		const coveredEnd = end > start && value[end - 1] === '\n' ? end - 1 : end;
		const lineStarts = [firstLineStart];
		for (
			let newline = value.indexOf('\n', firstLineStart);
			newline !== -1 && newline < coveredEnd;
		) {
			lineStarts.push(newline + 1);
			newline = value.indexOf('\n', newline + 1);
		}
		const insertions = lineStarts.map((at, index) => ({
			at,
			text:
				format === 'heading'
					? '# '
					: format === 'bulletList'
						? '- '
						: format === 'numberedList'
							? `${index + 1}. `
							: '> ',
		}));
		const shiftBeforeStart = insertions.reduce(
			(total, insertion) => total + (insertion.at <= start ? insertion.text.length : 0),
			0,
		);
		const shiftBeforeEnd = insertions.reduce(
			(total, insertion) => total + (insertion.at <= end ? insertion.text.length : 0),
			0,
		);
		insertText(insertions, start + shiftBeforeStart, end + shiftBeforeEnd);
	}

	/**
	 * キャレット位置（選択中なら選択範囲を置き換えて）に文字列を差し込む。
	 * 絵文字挿入のように「装飾ではないただの挿入」のための入口で、
	 * メンションの選択範囲の付け替えは insertText がまとめて面倒を見る。
	 */
	export function insertAtCaret(text: string) {
		if (disabled || !text) return;
		const start = selectionStart();
		const end = selectionEnd();
		// 選択範囲があるときは insertText では消せないので、先に本文から取り除く。
		if (start !== end) {
			value = `${value.slice(0, start)}${value.slice(end)}`;
			const shrink = <T extends { start: number; end: number }>(items: T[]) =>
				items.flatMap((item) =>
					item.start < end && item.end > start
						? []
						: [
								{
									...item,
									start: item.start >= end ? item.start - (end - start) : item.start,
									end: item.end >= end ? item.end - (end - start) : item.end,
								},
							],
				);
			mentions = shrink(mentions);
			emojis = shrink(emojis);
		}
		insertText([{ at: start, text }], start + text.length, start + text.length);
	}

	/**
	 * キャレット位置に1行のブロック（記事本文の画像など）を差し込む。前後の文と
	 * 同じ行にならないよう、必要なら改行を足す。
	 */
	export function insertBlock(text: string) {
		if (disabled || !text) return;
		const at = selectionEnd();
		const prefix = at > 0 && value[at - 1] !== '\n' ? '\n' : '';
		const suffix = value[at] === '\n' ? '' : '\n';
		const inserted = `${prefix}${text}${suffix}`;
		insertText([{ at, text: inserted }], at + inserted.length, at + inserted.length);
	}

	/** Unicode は文字として、Bluemoji は :name: と追跡可能な参照範囲として挿入する。 */
	export function insertEmoji(emoji: string | EmojiView) {
		if (typeof emoji === 'string') {
			insertAtCaret(emoji.normalize('NFC'));
			return;
		}
		const start = selectionStart();
		insertAtCaret(emoji.name);
		emojis = [...emojis, { start, end: start + emoji.name.length, emoji }].sort(
			(a, b) => a.start - b.start,
		);
	}

	/**
	 * `#tag ` を差し込む。タグ facet は直前が空白か行頭のときだけ付くので、
	 * 文字に続いていれば空白を補う。後ろに空白が無ければ1つ足して続けて打てるようにする。
	 */
	export function insertTag(tag: string) {
		const body = tag.replace(/^[#＃]+/, '').trim();
		if (!body) return;
		const start = selectionStart();
		const end = selectionEnd();
		const before = start > 0 ? value[start - 1] : '';
		const after = value[end] ?? '';
		const prefix = before && !/\s/.test(before) ? ' ' : '';
		const suffix = after && /\s/.test(after) ? '' : ' ';
		insertAtCaret(`${prefix}#${body}${suffix}`);
	}

	export function applyMarkdown(format: MarkdownFormat) {
		if (disabled) return;
		if (format === 'bold') applyInlineFormat('**', '**', m.markdownBoldPlaceholder());
		else if (format === 'italic') applyInlineFormat('*', '*', m.markdownItalicPlaceholder());
		else if (format === 'strike') applyInlineFormat('~~', '~~', m.markdownStrikePlaceholder());
		else applyLineFormat(format);
	}

	export function applyContentWarning() {
		if (disabled) return;
		const previous = value;
		const result = wrapContentWarning(previous, selectionStart(), selectionEnd());
		if (result.text === previous) return;
		const remap = <T extends { start: number; end: number }>(items: T[]) =>
			items.map((item) => ({
				...item,
				...remapContentWarningSelection(previous, result, item.start, item.end),
			}));
		mentions = remap(mentions);
		emojis = remap(emojis);
		setText(result.text, result.selectionStart, result.selectionEnd);
		close();
		focusEditor();
		onselectionchange?.(result.selectionStart !== result.selectionEnd);
	}

	function choose(actor: ActorView) {
		if (!token || token.kind !== 'mention') return;
		const label = `@${actor.handle}`;
		const suffix = value.slice(token.end);
		const trailingSpace = suffix.startsWith(' ') ? '' : ' ';
		const replacementLength = label.length + trailingSpace.length;
		const delta = replacementLength - (token.end - token.start);
		value = `${value.slice(0, token.start)}${label}${trailingSpace}${suffix}`;
		mentions = [
			...mentions.flatMap((mention) => {
				if (mention.end <= token!.start) return [mention];
				if (mention.start >= token!.end)
					return [{ ...mention, start: mention.start + delta, end: mention.end + delta }];
				return [];
			}),
			{ start: token.start, end: token.start + label.length, did: actor.did, handle: actor.handle },
		].sort((a, b) => a.start - b.start);
		emojis = shiftedSelections(emojis, token.start, token.end, delta);
		const caret = token.start + label.length + trailingSpace.length;
		setText(value, caret);
		close();
		focusEditor();
	}

	// タグはテキストだけで facet になるので、選択範囲は持たず置き換えるだけ。
	function chooseTag(tag: TagSuggestionView) {
		if (!token || token.kind !== 'tag') return;
		const label = `${token.marker}${tag.tag}`;
		const suffix = value.slice(token.end);
		const trailingSpace = suffix.startsWith(' ') ? '' : ' ';
		const delta = label.length + trailingSpace.length - (token.end - token.start);
		value = `${value.slice(0, token.start)}${label}${trailingSpace}${suffix}`;
		mentions = shiftedSelections(mentions, token.start, token.end, delta);
		emojis = shiftedSelections(emojis, token.start, token.end, delta);
		setText(value, token.start + label.length + trailingSpace.length);
		close();
		focusEditor();
	}

	function chooseEmoji(suggestion: EmojiSuggestion) {
		if (!token || token.kind !== 'emoji') return;
		const replacement = replaceEmojiSuggestion(value, token, suggestion.emoji);
		value = replacement.text;
		mentions = shiftedSelections(mentions, token.start, token.end, replacement.delta);
		const shifted = shiftedSelections(emojis, token.start, token.end, replacement.delta);
		// Unicode 絵文字は文字そのものなので、参照範囲として追跡しない。
		emojis =
			suggestion.kind === 'custom'
				? [
						...shifted,
						{ start: replacement.start, end: replacement.end, emoji: suggestion.emoji },
					].sort((a, b) => a.start - b.start)
				: shifted;
		const caret = replacement.end;
		setText(value, caret);
		close();
		focusEditor();
	}

	function runFormat(format: MarkdownFormat) {
		applyMarkdown(format);
		return true;
	}

	// 候補が出ている間だけ、矢印・Enter・Tab・Esc を候補の操作に使う。
	// 変換中（IME）のキー入力は CodeMirror がここへ渡さない。
	function suggestionsOpen() {
		if (!token || !activeSuggest.items.length) return false;
		// 応答待ちの絞り込みで候補が減ると activeIndex が末尾を追い越すことがある。
		activeIndex = Math.min(activeIndex, activeSuggest.items.length - 1);
		return true;
	}

	function moveSuggestion(direction: 1 | -1) {
		if (!suggestionsOpen()) return false;
		const count = activeSuggest.items.length;
		activeIndex = (activeIndex + direction + count) % count;
		return true;
	}

	function chooseActive() {
		if (!suggestionsOpen() || !token) return false;
		if (token.kind === 'tag') chooseTag(tagSuggest.items[activeIndex]);
		else if (token.kind === 'emoji') chooseEmoji(emojiSuggest.items[activeIndex]);
		else choose(suggest.items[activeIndex]);
		return true;
	}

	const LIST_ITEM = /^(?:([-*])|(\d{1,9})([.)]))[ \t]+/;

	/** 箇条書きの行末で Enter を押すと次の項目を始め、空の項目で押すと箇条書きを終える。 */
	function continueList(target: EditorView) {
		const { state } = target;
		const range = state.selection.main;
		const line = state.doc.lineAt(range.head);
		if (!range.empty || range.head !== line.to) return false;
		const item = LIST_ITEM.exec(line.text);
		if (!item) return false;
		if (item[0].length === line.text.length) {
			target.dispatch({ changes: { from: line.from, to: line.to }, userEvent: 'delete' });
			return true;
		}
		const marker = item[1] ? `${item[1]} ` : `${Number(item[2]) + 1}${item[3]} `;
		target.dispatch(state.replaceSelection(`\n${marker}`), { userEvent: 'input' });
		return true;
	}

	function closeSuggestions() {
		if (!token) return false;
		close();
		return true;
	}

	/** textarea のときのキー操作。CodeMirror の keymap と同じ関数へ振り分ける。 */
	function handleKeydown(event: KeyboardEvent) {
		// 変換中（IME）のキー入力は候補の操作にも送信にも使わない。
		if (event.isComposing || event.keyCode === 229) return;
		const mod = (event.ctrlKey || event.metaKey) && !event.altKey;
		const key = event.key.toLowerCase();
		const handled =
			mod && event.key === 'Enter'
				? (onsubmit?.(), true)
				: mod && key === 'b' && !event.shiftKey
					? runFormat('bold')
					: mod && key === 'i' && !event.shiftKey
						? runFormat('italic')
						: mod && key === 's' && event.shiftKey
							? runFormat('strike')
							: event.key === 'ArrowDown'
								? moveSuggestion(1)
								: event.key === 'ArrowUp'
									? moveSuggestion(-1)
									: event.key === 'Enter' || event.key === 'Tab'
										? chooseActive()
										: event.key === 'Escape'
											? closeSuggestions()
											: false;
		if (handled) event.preventDefault();
	}
</script>

<div class="mention-textarea">
	{#if plainTextarea}
		<textarea
			bind:this={textarea}
			class="composer-input composer-textarea"
			{id}
			{placeholder}
			{disabled}
			aria-label={ariaLabel}
			lang={document.documentElement.lang || 'ja'}
			{value}
			oninput={handleInput}
			oncompositionstart={() => oncompositionchange?.(true)}
			oncompositionend={() => oncompositionchange?.(false)}
			onclick={detectToken}
			onselect={() => onselectionchange?.(selectionStart() !== selectionEnd())}
			onkeyup={(event) => {
				if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(event.key)) detectToken();
			}}
			onkeydown={handleKeydown}
			{onpaste}
			onblur={() => setTimeout(close, 150)}
		></textarea>
	{:else}
		<div bind:this={host} class="composer-input-host"></div>
	{/if}
	<!--
		タグは新しく作ることも多いので、既存タグが見つかったときだけ出す。
		「該当なし」やスケルトンを毎回挟むと、打っている途中がうるさい。
	-->
	{#if token && (token.kind !== 'tag' || tagSuggest.items.length)}
		<div
			bind:this={suggestionLayer}
			use:portal
			class="mention-suggestions-portal"
			class:positioned={suggestionPositioned}
			style={suggestionStyle}
		>
			{#if token.kind === 'mention'}
				<ActorSuggestionList
					actors={suggest.items}
					pending={suggest.pending}
					{activeIndex}
					onchoose={choose}
				/>
			{:else if token.kind === 'tag'}
				<TagSuggestionList
					tags={tagSuggest.items}
					marker={token.marker}
					{activeIndex}
					onchoose={chooseTag}
				/>
			{:else}
				<EmojiSuggestionList
					emojis={emojiSuggest.items}
					pending={emojiSuggest.pending}
					{activeIndex}
					onchoose={chooseEmoji}
				/>
			{/if}
		</div>
	{/if}
</div>
