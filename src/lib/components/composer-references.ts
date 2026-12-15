import { invertedEffects } from '@codemirror/commands';
import {
	StateEffect,
	StateField,
	Transaction,
	type ChangeDesc,
	type EditorState,
	type Extension,
	type TransactionSpec,
} from '@codemirror/state';
import type { ComposerSelections } from './composer-decorations';

const count = ({ mentions, emojis }: ComposerSelections) => mentions.length + emojis.length;

function mapRanges<T extends { start: number; end: number }>(ranges: T[], changes: ChangeDesc) {
	return ranges.flatMap((range) => {
		let broken = false;
		changes.iterChangedRanges((from, to) => {
			if (from < range.end && to > range.start) broken = true;
		});
		if (broken) return [];
		return [
			{ ...range, start: changes.mapPos(range.start, 1), end: changes.mapPos(range.end, -1) },
		];
	});
}

/** 本文の変更に合わせて参照の位置を直す。途中が変わった参照は外す。 */
const mapReferences = (references: ComposerSelections, changes: ChangeDesc): ComposerSelections =>
	changes.empty || !count(references)
		? references
		: {
				mentions: mapRanges(references.mentions, changes),
				emojis: mapRanges(references.emojis, changes),
			};

/** 参照を丸ごと置き換える。位置は、この変更を適用した後の本文のもの。 */
export const setReferences = StateEffect.define<ComposerSelections>({ map: mapReferences });

const field = StateField.define<ComposerSelections>({
	create: () => ({ mentions: [], emojis: [] }),
	update(references, transaction) {
		let next = mapReferences(references, transaction.changes);
		for (const effect of transaction.effects) if (effect.is(setReferences)) next = effect.value;
		return next;
	},
});

/** 変更前の参照を履歴に積み、取り消し・やり直しで文字と一緒に戻す。 */
const restoreOnUndo = invertedEffects.of((transaction) => {
	const before = transaction.startState.field(field);
	const replaced = transaction.effects.some((effect) => effect.is(setReferences));
	// 位置がずれただけの参照は、逆向きの変更でそのまま元の位置へ戻る。
	if (!replaced && count(transaction.state.field(field)) === count(before)) return [];
	return [setReferences.of(before)];
});

export const composerReferences = (initial: ComposerSelections): Extension => [
	field.init(() => initial),
	restoreOnUndo,
];

export const referencesOf = (state: EditorState) => state.field(field);

/** 本文を変えずに参照だけをそろえる。空の取り消し単位を作らないよう履歴に積まない。 */
export const syncReferences = (references: ComposerSelections): TransactionSpec => ({
	effects: setReferences.of(references),
	annotations: Transaction.addToHistory.of(false),
});

const REMEMBERED = 200;

/**
 * textarea（Android）の取り消し用。ブラウザの履歴には参照を載せられず、どこまで戻るかも
 * 分からないので、本文ごとに参照を覚えておき、戻った本文と一致したものを使う。
 */
export function createReferenceMemory() {
	const states = new Map<string, ComposerSelections>();
	return {
		remember(text: string, references: ComposerSelections) {
			if (!count(references) && !states.has(text)) return;
			states.delete(text);
			states.set(text, references);
			if (states.size > REMEMBERED) states.delete(states.keys().next().value!);
		},
		recall: (text: string) => states.get(text),
	};
}
