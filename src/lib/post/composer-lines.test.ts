import { describe, expect, it } from 'vitest';
import { composerLines, listItem } from './composer-lines';

const hidden = (source: string) => composerLines(source).map((line) => line.hidden);

describe('composerLines', () => {
	it('hides bullet and quote markers only', () => {
		expect(hidden('- あ\n*  い\n> う\n>え\n1. お\n# か\nき')).toEqual([2, 3, 2, 1, 0, 0, 0]);
	});

	it('keeps markers visible in code blocks and rules', () => {
		expect(hidden('```\n- a\n> b\n```\n- - -\n* * *')).toEqual([0, 0, 0, 0, 0, 0]);
	});

	it('shows a bullet as soon as the marker is typed', () => {
		expect(composerLines('- ')).toEqual([{ kind: 'ul', hidden: 2 }]);
		expect(hidden('```\n- ')).toEqual([0, 0]);
	});

	it('returns one entry per line', () => {
		for (const source of ['', '\n', 'a\n\n- b\n', '```\n\n'])
			expect(composerLines(source)).toHaveLength(source.split('\n').length);
	});
});

describe('listItem', () => {
	it('gives the next marker for lists', () => {
		expect(listItem('- a', 'ul')).toEqual({ length: 2, next: '- ' });
		expect(listItem('9) a', 'ol')).toEqual({ length: 3, next: '10) ' });
		expect(listItem('1. ', 'p')).toEqual({ length: 3, next: '2. ' });
	});

	it('does not treat code or rules as lists', () => {
		expect(listItem('- a', 'code')).toBeUndefined();
		expect(listItem('- - -', 'rule')).toBeUndefined();
	});
});
