import { afterEach, describe, expect, it } from 'vitest';
import { setLocalePreference } from '$lib/i18n/i18n.svelte';
import { cardFromProfile } from '$lib/card/data';
import type { ProfileDetail } from '$lib/api/types';
import { appLink, localText } from './apps';

describe('使っているアプリ（PROFILE-13・API-27）', () => {
	afterEach(() => {
		setLocalePreference('ja');
	});

	it('表示言語の文言を選び、言語の区別が無いものはそのまま返す', () => {
		const name = { ja: 'めやすあっと', en: 'MeyasuAt' };
		setLocalePreference('ja');
		expect(localText(name)).toBe('めやすあっと');
		setLocalePreference('en');
		expect(localText(name)).toBe('MeyasuAt');
		expect(localText('AnkiAt')).toBe('AnkiAt');
	});

	it('httpsのリンクだけを使う', () => {
		expect(appLink('https://ankiat.suibari.com/deck/a')).toBe('https://ankiat.suibari.com/deck/a');
		for (const url of ['javascript:alert(1)', 'http://example.com', '/settings', '', undefined])
			expect(appLink(url)).toBeUndefined();
	});

	it('名刺のデータに、使っているアプリを渡す', () => {
		const apps = [
			{ id: 'future', name: 'Future', url: 'https://example.com', icon: '/api/app-icon/future' },
		];
		const profile = {
			did: 'did:plc:a',
			handle: 'a.example',
			tagline: 'ひとこと',
			apps,
		} as ProfileDetail;
		expect(cardFromProfile(profile, 'https://nagi.example')?.apps).toEqual(apps);
	});
});
