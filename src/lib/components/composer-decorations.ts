import { selectLineBoundaryBackward } from '@codemirror/commands';
import {
	EditorSelection,
	EditorState,
	Prec,
	StateEffect,
	type Text,
	type Extension,
	type Range,
} from '@codemirror/state';
import {
	Decoration,
	EditorView,
	keymap,
	ViewPlugin,
	WidgetType,
	type DecorationSet,
	type ViewUpdate,
} from '@codemirror/view';
import type { EmojiSelection, MentionSelection } from '$lib/atproto/facets';
import { highlightComposerText } from '$lib/post/composer-highlight';
import { composerLines, listItem, type ComposerLine } from '$lib/post/composer-lines';

export type ComposerSelections = {
	mentions: MentionSelection[];
	emojis: EmojiSelection[];
};

/** メンション等の選択範囲だけが変わったとき、装飾を組み直させる。 */
export const refreshDecorations = StateEffect.define<null>();

/** 箇条書きの `- ` を、投稿と同じ「•」に見せる。 */
class BulletWidget extends WidgetType {
	eq() {
		return true;
	}

	toDOM() {
		const bullet = document.createElement('span');
		bullet.className = 'md-bullet';
		bullet.textContent = '•';
		return bullet;
	}
}

const bullet = Decoration.replace({ widget: new BulletWidget() });
const hidden = Decoration.replace({});
const listMarker = Decoration.mark({ class: 'md-list-marker' });
const marks = new Map<string, Decoration>();
const markFor = (className: string) => {
	let mark = marks.get(className);
	if (!mark) marks.set(className, (mark = Decoration.mark({ class: className })));
	return mark;
};

// 本文（Text）は不変なので、同じ本文の判定を装飾・カーソル・キー操作で共有できる。
const analyzed = new WeakMap<Text, ComposerLine[]>();
function linesOf(doc: Text) {
	let lines = analyzed.get(doc);
	if (!lines) analyzed.set(doc, (lines = composerLines(doc.toString())));
	return lines;
}

/** pos のある行と、その種別・隠したマーカーの直後の位置。 */
function lineInfo(doc: Text, pos: number) {
	const line = doc.lineAt(pos);
	const { kind, hidden } = linesOf(doc)[line.number - 1];
	return { line, kind, contentStart: line.from + hidden };
}

function build(view: EditorView, selections: ComposerSelections) {
	const doc = view.state.doc;
	const lines = highlightComposerText(doc.toString(), selections.mentions, selections.emojis);
	const model = linesOf(doc);
	const decorations: Range<Decoration>[] = [];
	const atomic: Range<Decoration>[] = [];
	lines.forEach((line, index) => {
		const { from, text } = doc.line(index + 1);
		const { kind, hidden: hiddenLength } = model[index];
		if (kind) decorations.push(Decoration.line({ attributes: { 'data-block': kind } }).range(from));

		// 箇条書きと引用のマーカーは投稿でも表示されないので、入力欄でも隠して「•」や罫線にする。
		// ひとかたまりで消せるよう atomic にし、Backspace 1 回で普通の行へ戻せるようにする。
		if (hiddenLength) {
			const range = (kind === 'ul' ? bullet : hidden).range(from, from + hiddenLength);
			decorations.push(range);
			atomic.push(range);
		}
		const ordered = kind === 'ol' ? listItem(text, kind) : undefined;
		if (ordered) decorations.push(listMarker.range(from, from + ordered.length));

		let offset = 0;
		for (const segment of line.segments) {
			const start = Math.max(offset, hiddenLength);
			const end = offset + segment.text.length;
			if (segment.className && end > start)
				decorations.push(markFor(segment.className).range(from + start, from + end));
			offset = end;
		}
	});
	return { decorations: Decoration.set(decorations, true), atomic: Decoration.set(atomic, true) };
}

/**
 * キャレットを隠したマーカーの手前に置かない。Home やクリックで行頭へ行っても本文の先頭へ寄せ、
 * そこで Backspace を押すとマーカーごと消えて普通の行へ戻る（note と同じ操作感）。
 * 範囲選択は寄せない。寄せると、全選択して消してもマーカーが残り、次の行頭まで選んで消すと
 * 次の行のマーカーまで消える。
 */
const keepCaretAfterMarker = EditorState.transactionFilter.of((transaction) => {
	if (!transaction.selection) return transaction;
	const doc = transaction.newDoc;
	let moved = false;
	const ranges = transaction.selection.ranges.map((range) => {
		if (!range.empty) return range;
		const { contentStart } = lineInfo(doc, range.head);
		if (range.head >= contentStart) return range;
		moved = true;
		return EditorSelection.cursor(contentStart);
	});
	if (!moved) return transaction;
	return [
		transaction,
		{
			selection: EditorSelection.create(ranges, transaction.selection.mainIndex),
			sequential: true,
		},
	];
});

/** 隠したマーカーの直後から左へ出るときは、前の行の末尾へ移す。 */
function leaveMarkerLeft(view: EditorView) {
	const { main } = view.state.selection;
	if (!main.empty) return false;
	const { line, contentStart } = lineInfo(view.state.doc, main.head);
	if (contentStart === line.from || main.head !== contentStart || line.number === 1) return false;
	view.dispatch({
		selection: { anchor: line.from - 1 },
		scrollIntoView: true,
		userEvent: 'select',
	});
	return true;
}

/** 行頭までの選択は本文の先頭で止め、書き直しても箇条書きや引用のまま残す。 */
function selectToContentStart(view: EditorView) {
	const { main } = view.state.selection;
	const { contentStart } = lineInfo(view.state.doc, main.head);
	if (main.head < contentStart || main.anchor < contentStart)
		return selectLineBoundaryBackward(view);
	selectLineBoundaryBackward(view);
	const { head } = view.state.selection.main;
	if (head < contentStart)
		view.dispatch({
			selection: { anchor: main.anchor, head: contentStart },
			userEvent: 'select',
		});
	return true;
}

/** 箇条書きの行末で Enter を押すと次の項目を始め、空の項目で押すと箇条書きを終える。 */
export function continueList(view: EditorView) {
	const { state } = view;
	const range = state.selection.main;
	const { line, kind } = lineInfo(state.doc, range.head);
	if (!range.empty || range.head !== line.to) return false;
	const item = listItem(line.text, kind);
	if (!item) return false;
	if (item.length === line.text.length)
		view.dispatch({ changes: { from: line.from, to: line.to }, userEvent: 'delete' });
	else view.dispatch(state.replaceSelection(`\n${item.next}`), { userEvent: 'input' });
	return true;
}

const markerKeymap = Prec.high(
	keymap.of([
		{ key: 'ArrowLeft', run: leaveMarkerLeft },
		{ key: 'Mod-ArrowLeft', mac: 'Alt-ArrowLeft', run: leaveMarkerLeft },
		{ mac: 'Ctrl-b', run: leaveMarkerLeft },
		{ key: 'Shift-Home', run: selectToContentStart },
		{ mac: 'Shift-Cmd-ArrowLeft', run: selectToContentStart },
		{ mac: 'Shift-Ctrl-a', run: selectToContentStart },
	]),
);

/**
 * 入力欄の装飾。投稿時と同じ規則（highlightComposerText）で判定し、見出しの大きさや
 * 箇条書きの「•」まで投稿後の見た目に寄せる。記法の文字は `**` や `## ` のように薄く残す。
 */
export function composerDecorations(selections: () => ComposerSelections): Extension {
	const plugin = ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			atomic: DecorationSet;

			constructor(view: EditorView) {
				({ decorations: this.decorations, atomic: this.atomic } = build(view, selections()));
			}

			update(update: ViewUpdate) {
				const refreshed = update.transactions.some((transaction) =>
					transaction.effects.some((effect) => effect.is(refreshDecorations)),
				);
				if (update.docChanged || refreshed)
					({ decorations: this.decorations, atomic: this.atomic } = build(
						update.view,
						selections(),
					));
			}
		},
		{
			decorations: (value) => value.decorations,
			provide: (plugin) =>
				EditorView.atomicRanges.of((view) => view.plugin(plugin)?.atomic ?? Decoration.none),
		},
	);
	return [plugin, keepCaretAfterMarker, markerKeymap];
}
