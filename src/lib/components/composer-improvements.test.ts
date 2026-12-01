import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');
const composer = read('./Composer.svelte');
const editor = read('./ComposerEditor.svelte');
const modal = read('./PostModalShell.svelte');
const signedInModal = read('./PostModal.svelte');
const guestModal = read('./GuestPostModal.svelte');
const input = read('./ComposerInput.svelte');
const decorations = read('./composer-decorations.ts');
const embeds = read('./composer-embeds.ts');
const styles = read('../../routes/styles/components.css');

describe('rich composer improvements', () => {
	it('decorates the input in place instead of showing a separate preview', () => {
		expect(editor).not.toContain('RichText');
		expect(editor).not.toContain('role="tablist"');
		expect(input).toContain('new EditorView(');
		expect(input).toContain('composerDecorations(() => ({ mentions, emojis }))');
		expect(decorations).toContain('highlightComposerText(');
		// しっかりは本文 1 列になったので、広い画面でもモーダルを広げない
		expect(modal).not.toContain('1040px');
	});

	it('falls back to a plain textarea on Android, where CodeMirror cannot take input', () => {
		expect(input).toContain('const plainTextarea = usesPlainTextarea();');
		expect(embeds).toContain('/Android/i.test(navigator.userAgent)');
		expect(input).toMatch(/\{#if plainTextarea\}\s*<textarea/);
		expect(input).toContain('onkeydown={handleKeydown}');
	});

	it('hides only the formatting buttons in simple mode', () => {
		expect(editor).toMatch(/\{#if isWideComposer\(mode\)\}\s*<MarkdownPalette/);
	});

	it('sets the input in the same type as the posted text', () => {
		expect(styles).toMatch(
			/\.mention-textarea \.composer-input \.cm-content \{[^}]*font-size: var\(--markdown-font-size\);\s*line-height: var\(--markdown-line-height\);/,
		);
		expect(styles).toMatch(
			/\.post-text \{[\s\S]*?font-size: var\(--markdown-font-size\);\s*line-height: var\(--markdown-line-height\);/,
		);
		// 見出しは投稿の h3〜h5 と同じ共通変数を使う
		expect(styles).toMatch(
			/\.composer-input \.cm-line\[data-block='h1'\] \{\s*font-size: var\(--markdown-h1-size\);/,
		);
		expect(styles).toMatch(
			/\.composer-input \.cm-line\[data-block='h2'\] \{\s*font-size: var\(--markdown-h2-size\);/,
		);
		expect(styles).toMatch(
			/\.composer-input \.cm-line\[data-block='h3'\] \{\s*font-size: var\(--markdown-h3-size\);/,
		);
		// 箇条書きの `- ` は「•」で見せる
		expect(decorations).toContain("bullet.textContent = '•'");
	});

	it('renders one draft control in both modes and debounces rich autosave', () => {
		expect(composer.match(/class="icon-action draft-open"/g)).toHaveLength(1);
		expect(composer).toContain('!isWideComposer(mode)');
		expect(composer).toContain('setTimeout(() => void startDraftSave(key, draftSnapshot()), 1500)');
		// 下書きの画像は、保存先が自分の PDS の人だけ含める（POST-06・POST-14）。
		expect(composer).toMatch(/attachments: spaceStorage\s*\?[\s\S]*?: \[\],/);
		expect(composer).toContain("draftSaveStatus === 'saving'");
		expect(composer).toContain('await finishDraftSaves()');
	});

	it('keeps the modal mode until posting and resets it only after success', () => {
		expect(modal).toContain('onmodechange?.(nextMode)');
		expect(signedInModal).toContain('mode = getComposerMode()');
		expect(signedInModal).toContain('mode = resetComposerMode()');
		// ゲストはブログと3行日記にできないので、保存済みのそれらは rich へ読み替えて復元する。
		expect(guestModal).toContain('const stored = getComposerMode()');
		expect(guestModal).toContain("mode = isPlainPostMode(stored) ? stored : 'rich'");
		expect(guestModal).toContain('mode = resetComposerMode()');
	});

	it('keeps markdown headings shared with the input preview', () => {
		expect(styles).toMatch(/\.post-text h3\s*\{\s*font-size: var\(--markdown-h1-size\);/);
		expect(styles).toMatch(/\.post-text h4\s*\{\s*font-size: var\(--markdown-h2-size\);/);
		expect(styles).toMatch(/\.post-text h5\s*\{\s*font-size: var\(--markdown-h3-size\);/);
	});

	it('keeps markdown lists flush with the surrounding text', () => {
		expect(styles).toMatch(/\.post-text ul,\s*\.post-text ol\s*\{\s*margin: 0;/);
		// 項目の間やブロックの間に、入力には無い余白を足さない
		expect(styles).not.toContain('.post-text li + li');
		expect(styles).not.toContain('.post-text > * + *');
	});

	it('routes emoji choices through the shared suggestion keyboard handling', () => {
		expect(input).toContain("token.kind === 'emoji'");
		expect(input).toContain('chooseActive() || continueList(target)');
		expect(input).toContain("{ key: 'Tab', run: chooseActive }");
		expect(input).toContain('<EmojiSuggestionList');
	});

	it('anchors suggestions to the caret and clamps them to the viewport', () => {
		expect(input).toContain('const caret = caretRect()');
		expect(input).toContain('view?.coordsAtPos(view.state.selection.main.head)');
		expect(input).toContain('Math.max(margin, caret.left)');
	});
});
