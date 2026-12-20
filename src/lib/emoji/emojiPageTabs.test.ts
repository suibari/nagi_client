import { describe, expect, it } from 'vitest';
import { EMOJI_PAGE_TABS, emojiPageTabParam, resolveEmojiPageTab } from './emojiPageTabs';

describe('絵文字ページのタブ（EMOJI-10）', () => {
	it('「えもじをつくる」「えもじずかん」「Myえもじ」の順に並ぶ', () => {
		expect(EMOJI_PAGE_TABS).toEqual(['create', 'guide', 'mine']);
	});

	it('generate は「えもじをつくる」を開いて AIでつくる へ移る', () => {
		expect(resolveEmojiPageTab('generate')).toEqual({ tab: 'create', section: 'generate' });
	});

	it('guide はえもじずかん、mine はMyえもじを開く', () => {
		expect(resolveEmojiPageTab('guide')).toEqual({ tab: 'guide' });
		expect(resolveEmojiPageTab('mine')).toEqual({ tab: 'mine' });
	});

	it('値が無いときや不正な値・廃止した値は既定のタブにする', () => {
		for (const value of [null, '', 'single', 'batch', 'create', 'MINE', 'guide?']) {
			expect(resolveEmojiPageTab(value).tab).toBe('create');
		}
		expect(resolveEmojiPageTab('single').section).toBeUndefined();
	});

	it('既定のタブはURLに残さない', () => {
		expect(emojiPageTabParam('create')).toBeUndefined();
		expect(emojiPageTabParam('guide')).toBe('guide');
		expect(emojiPageTabParam('mine')).toBe('mine');
	});
});
