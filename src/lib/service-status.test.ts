import { afterEach, describe, expect, it } from 'vitest';
import { setLocalePreference } from '$lib/i18n/i18n.svelte';
import { serviceStatusUrl } from './service-status';

afterEach(() => setLocalePreference('ja'));

describe('serviceStatusUrl（UI-27）', () => {
	it('表示言語に合ったページを、末尾の / 付きで開く', () => {
		setLocalePreference('ja');
		expect(serviceStatusUrl()).toBe('https://bot-tan.com/status/');
		setLocalePreference('en');
		expect(serviceStatusUrl()).toBe('https://bot-tan.com/en/status/');
	});
});
