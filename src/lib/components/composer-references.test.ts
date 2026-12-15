import { history, redo, undo } from '@codemirror/commands';
import { EditorState, type TransactionSpec } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import type { EmojiView } from '$lib/api/types';
import {
	composerReferences,
	createReferenceMemory,
	referencesOf,
	setReferences,
	syncReferences,
} from './composer-references';

const TEXT = '@a.test と star です';
const emoji = { uri: 'at://x/y/z', cid: 'c', did: 'did:x', name: 'star' } as EmojiView;
const mention = { start: 0, end: 7, did: 'did:a', handle: 'a.test' };
const initial = { mentions: [mention], emojis: [{ start: 10, end: 14, emoji }] };

function editor(doc = TEXT, references = initial) {
	let state = EditorState.create({
		doc,
		extensions: [history(), composerReferences(references)],
	});
	const target = {
		get state() {
			return state;
		},
		dispatch: (transaction: { state: EditorState }) => {
			state = transaction.state;
		},
	};
	return {
		apply: (spec: TransactionSpec) => (state = state.update(spec).state),
		undo: () => undo(target),
		redo: () => redo(target),
		text: () => state.doc.toString(),
		references: () => referencesOf(state),
	};
}

describe('入力欄の参照と取り消し', () => {
	it('消したメンションと絵文字の参照が、元に戻すと戻り、やり直すと外れる', () => {
		const input = editor();
		input.apply({ changes: { from: 0, to: TEXT.length }, userEvent: 'delete' });
		expect(input.references()).toEqual({ mentions: [], emojis: [] });
		input.undo();
		expect(input.text()).toBe(TEXT);
		expect(input.references()).toEqual(initial);
		input.redo();
		expect(input.references()).toEqual({ mentions: [], emojis: [] });
		input.undo();
		expect(input.references()).toEqual(initial);
	});

	it('1文字ずつ消しても、まとめて元に戻せば参照が戻る', () => {
		const input = editor('前 @a.test', {
			mentions: [{ ...mention, start: 2, end: 9 }],
			emojis: [],
		});
		for (let end = 9; end > 0; end--)
			input.apply({ changes: { from: end - 1, to: end }, userEvent: 'delete.backward' });
		while (input.undo());
		expect(input.text()).toBe('前 @a.test');
		expect(input.references().mentions).toEqual([{ ...mention, start: 2, end: 9 }]);
	});

	it('消した後に前へ書き足してから順に戻しても、位置がずれない', () => {
		const input = editor();
		input.apply({ changes: { from: 3, insert: 'x' } });
		expect(input.references().mentions).toEqual([]);
		expect(input.references().emojis[0]).toMatchObject({ start: 11, end: 15 });
		input.apply({ changes: { from: 0, insert: '前置き ' } });
		input.undo();
		input.undo();
		expect(input.text()).toBe(TEXT);
		expect(input.references()).toEqual(initial);
	});

	it('参照の前後への入力では参照を保つ', () => {
		const input = editor();
		input.apply({ changes: { from: 0, insert: '前' } });
		input.apply({ changes: { from: 8, insert: '後' } });
		expect(input.references().mentions).toEqual([{ ...mention, start: 1, end: 8 }]);
	});

	it('参照ごと本文を差し替えた変更も、元に戻すと前の参照に戻る', () => {
		const input = editor();
		const next = { mentions: [], emojis: [{ start: 0, end: 4, emoji }] };
		input.apply({
			changes: { from: 0, to: TEXT.length, insert: 'star' },
			effects: setReferences.of(next),
		});
		input.undo();
		expect(input.references()).toEqual(initial);
		input.redo();
		expect(input.references()).toEqual(next);
	});

	it('参照だけをそろえる変更は、取り消しの単位にしない', () => {
		const input = editor(TEXT, { mentions: [], emojis: [] });
		input.apply(syncReferences(initial));
		expect(input.references()).toEqual(initial);
		expect(input.undo()).toBe(false);
	});
});

describe('textarea用の参照の記憶', () => {
	it('同じ本文に戻ったときの参照を返し、参照のない本文は覚えない', () => {
		const memory = createReferenceMemory();
		const empty = { mentions: [], emojis: [] };
		memory.remember(TEXT, initial);
		memory.remember('文字だけ', empty);
		expect(memory.recall(TEXT)).toEqual(initial);
		expect(memory.recall('文字だけ')).toBeUndefined();
		memory.remember(TEXT, empty);
		expect(memory.recall(TEXT)).toEqual(empty);
	});

	it('覚える数に上限がある', () => {
		const memory = createReferenceMemory();
		for (let index = 0; index <= 200; index++) memory.remember(`${index}`, initial);
		expect(memory.recall('0')).toBeUndefined();
		expect(memory.recall('200')).toEqual(initial);
	});
});
