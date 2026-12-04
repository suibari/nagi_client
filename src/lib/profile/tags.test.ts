import { describe, expect, it } from 'vitest';
import { selectProfileTags } from './tags';

describe('selectProfileTags', () => {
	it('keeps the first two analysis tags and one randomly selected interest', () => {
		expect(
			selectProfileTags(
				['analysis-1', 'analysis-2', 'analysis-3', 'analysis-4'],
				['a', 'b', 'c', 'd'],
				() => 0,
			),
		).toEqual(['analysis-1', 'analysis-2', 'b']);
	});

	it('fills with interests when analysis tags are short', () => {
		expect(selectProfileTags(['analysis-1'], ['a', 'b', 'c'], () => 0.99)).toEqual([
			'analysis-1',
			'a',
			'b',
		]);
		expect(selectProfileTags([], ['a', 'b', 'c', 'd'], () => 0.99)).toEqual(['a', 'b', 'c']);
	});

	it('fills with analysis tags when there are no interests', () => {
		expect(selectProfileTags(['a1', 'a2', 'a3', 'a4'], [])).toEqual(['a1', 'a2', 'a3']);
	});

	it('removes blanks, hash prefixes, duplicates, and interests already used as analysis tags', () => {
		expect(
			selectProfileTags(
				[' #Nagi ', 'nagi', '', '分析'],
				['NAGI', '＃音楽', '音楽', '散歩'],
				() => 0.99,
			),
		).toEqual(['Nagi', '分析', '音楽']);
	});
});
