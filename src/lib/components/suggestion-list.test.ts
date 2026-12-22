// 静的ソース検査は Vitest の Node 環境で実行する。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');

const suggestionList = read('./SuggestionList.svelte');
const componentsCss = read('../../routes/styles/components.css');

describe('suggestion list selection', () => {
	it('exposes the keyboard-selected option to styling and assistive technology', () => {
		expect(suggestionList).toContain('class:active={index === activeIndex}');
		expect(suggestionList).toContain('aria-selected={index === activeIndex}');
	});

	it('visually distinguishes the selected option from hover', () => {
		expect(componentsCss).toMatch(
			/\.mention-suggestions button:hover\s*\{[^}]*background:\s*var\(--bg-hover\);/s,
		);
		expect(componentsCss).toMatch(
			/\.mention-suggestions button\.active\s*\{[^}]*background:\s*var\(--accent-soft\);[^}]*color:\s*var\(--accent-strong\);[^}]*box-shadow:\s*inset 3px 0 0 var\(--accent\);/s,
		);
	});

	it('does not refer to the removed undefined surface tokens', () => {
		expect(componentsCss).not.toMatch(/var\(--bg-(?:subtle|soft)\)/);
	});
});

describe('`:` 候補の意味とホバー（EMOJI-14）', () => {
	const emojiList = read('./EmojiSuggestionList.svelte');
	const actorList = read('./ActorSuggestionList.svelte');
	const tagList = read('./TagSuggestionList.svelte');
	const composer = read('./ComposerInput.svelte');

	it('マウスを動かしたときだけ選択を動かし、タッチや止まったカーソルでは動かさない', () => {
		expect(suggestionList).toMatch(/onpointermove=\{onactivate/);
		expect(suggestionList).toContain('!event.movementX && !event.movementY');
		expect(suggestionList).toContain("event.pointerType !== 'mouse'");
	});

	it('ホバーで動いた選択では一覧をスクロールさせない', () => {
		expect(suggestionList).toMatch(
			/const fromHover = activeIndex === hoveredIndex;[\s\S]*if \(fromHover\) return;[\s\S]*scrollIntoView/,
		);
	});

	it('ホバーで選ぶのは `:` 候補だけで、@メンションと#タグには渡さない', () => {
		expect(emojiList).toContain('{onactivate}');
		expect(actorList).not.toContain('onactivate');
		expect(tagList).not.toContain('onactivate');
		expect(composer.match(/onactivate=/g)).toHaveLength(1);
		expect(composer).toMatch(
			/<EmojiSuggestionList[\s\S]*onactivate=\{\(index\) => \(activeIndex = index\)\}/,
		);
	});

	it('下端は読み上げの領域を置いたままにし、Unicode では隠す', () => {
		expect(emojiList).toContain('aria-live="polite"');
		expect(emojiList).toContain('aria-atomic="true"');
		expect(emojiList).toContain("hidden={meaning.kind !== 'custom'}");
		expect(emojiList).toMatch(/aria-busy=\{meaning\.kind === 'custom' && meaning\.loading\}/);
	});

	it('下端の高さを固定し、3行で切る', () => {
		expect(componentsCss).toMatch(
			/\.emoji-suggestion-meaning \{[^}]*height: calc\(var\(--meaning-line\) \* 3 \+ 15px\);/s,
		);
		expect(componentsCss).toMatch(/\.emoji-suggestion-meaning p \{[^}]*-webkit-line-clamp: 3;/s);
		expect(componentsCss).toMatch(
			/\.emoji-suggestion-panel > \.mention-suggestions \{[^}]*position: static;/s,
		);
	});
});
