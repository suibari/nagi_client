import { afterEach, describe, expect, it } from 'vitest';
import { setLocalePreference } from '$lib/i18n/i18n.svelte';
import { cardFromProfile } from '$lib/card/data';
import type { ProfileDetail } from '$lib/api/types';
import { attrpgJobName, knownApps, profileApp } from './apps';

describe('使っているアプリ（PROFILE-13）', () => {
	afterEach(() => {
		setLocalePreference('ja');
	});

	it('知らないアプリを捨て、AppViewの並びを保つ', () => {
		expect(knownApps(['trilinesat', 'future', 'toString', 'attrpg'])).toEqual([
			'trilinesat',
			'attrpg',
		]);
		expect(knownApps(undefined)).toEqual([]);
	});

	it('アプリの名前を表示言語で返す', () => {
		setLocalePreference('ja');
		expect(profileApp('meyasuat').name()).toBe('めやすあっと');
		setLocalePreference('en');
		expect(profileApp('meyasuat').name()).toBe('MeyasuAt');
	});

	it('知らない職業は名前を返さない', () => {
		setLocalePreference('ja');
		expect(attrpgJobName('detective')).toBe('探偵');
		expect(attrpgJobName('constructor')).toBeUndefined();
		expect(attrpgJobName('com.suibari.unknown')).toBeUndefined();
	});

	it('名刺のデータに、描けるアプリだけを渡す', () => {
		const profile = {
			did: 'did:plc:a',
			handle: 'a.example',
			tagline: 'ひとこと',
			apps: ['meyasuat', 'future'],
		} as ProfileDetail;
		expect(cardFromProfile(profile, 'https://nagi.example')?.apps).toEqual(['meyasuat']);
		expect(cardFromProfile({ ...profile, apps: undefined }, 'https://nagi.example')?.apps).toEqual(
			[],
		);
	});
});
