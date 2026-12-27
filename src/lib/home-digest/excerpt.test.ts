import { describe, expect, it } from 'vitest';
import type { PostView } from '$lib/api/types';
import { digestExcerpt } from './excerpt';

const post = (fields: Partial<PostView>) => ({ text: '', ...fields }) as PostView;

// FEED-33: 伏せた部分と警告の付いた投稿の本文は、まとめにも出さない。
describe('digestExcerpt', () => {
	it('flattens whitespace', () => {
		expect(digestExcerpt(post({ text: '一行目\n\n二行目  です' }))).toEqual({
			text: '一行目 二行目 です',
			masked: false,
		});
	});

	it('stops before the content warning marker', () => {
		expect(digestExcerpt(post({ text: 'ネタバレ注意 ||犯人は||' }))).toEqual({
			text: 'ネタバレ注意',
			masked: true,
		});
	});

	it('hides text of restricted or labeled posts', () => {
		expect(digestExcerpt(post({ text: '本文', cwRestricted: true }))).toEqual({
			text: '',
			masked: true,
		});
		expect(digestExcerpt(post({ text: '本文', moderationLabels: ['operator'] }))).toEqual({
			text: '',
			masked: true,
		});
	});
});
