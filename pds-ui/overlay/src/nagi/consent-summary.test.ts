import { describe, expect, it } from 'vitest';
import { summarizeScopes } from './consent-summary';

describe('summarizeScopes', () => {
	it('lists only what was asked for', () => {
		expect(summarizeScopes(['atproto', 'repo:com.suibari.nagi.post', 'blob:image/*'])).toEqual([
			'records',
			'media',
		]);
	});

	it('tells people about permissions it cannot explain', () => {
		expect(summarizeScopes(['atproto', 'account:email?action=manage'])).toEqual(['other']);
		expect(summarizeScopes(['transition:generic'])).toEqual(['other']);
	});

	it('does not add anything for the identity scope alone', () => {
		expect(summarizeScopes(['atproto'])).toEqual([]);
	});
});
