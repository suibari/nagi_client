import { afterEach, describe, expect, it } from 'vitest';
import { setLocalePreference } from '$lib/i18n/i18n.svelte';
import { cardFromProfile } from '$lib/card/data';
import type { ProfileDetail } from '$lib/api/types';
import { appLink, localText, widgetStyle } from './apps';
import widgetSource from '$lib/components/ProfileAppWidget.svelte?raw';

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

const luminance = (hex: string) => {
	const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex;
	const [r, g, b] = [1, 3, 5].map((start) => {
		const value = parseInt(full.slice(start, start + 2), 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (light + 0.05) / (dark + 0.05);
};

describe('ウィジェットの見た目（PROFILE-19）', () => {
	const content = { title: '題' };
	const looks = ['paper', 'letter', 'quest', 'record', 'cards', 'scoreboard', 'stickers'];

	it('知らない見た目は標準にし、中身が無ければ小さくする', () => {
		expect(widgetStyle({ look: 'paper', content })).toEqual({ look: 'paper', size: 'wide' });
		expect(widgetStyle({ look: 'paper' })).toEqual({ look: 'paper', size: 'small' });
		expect(widgetStyle({ look: 'hologram', content })).toEqual({ look: 'plain', size: 'medium' });
		expect(widgetStyle({ content })).toEqual({ look: 'plain', size: 'medium' });
	});

	it.each(looks)('%s の文字は、ライトでもダークでも地との比が4.5以上', (look) => {
		const block = widgetSource.match(
			new RegExp(`\\.widget\\[data-look='${look}'\\] \\{([^}]*)\\}`),
		)![1];
		const colors = (name: string) => {
			const value = block.match(new RegExp(`--w-${name}: ([^;]+);`))![1];
			const found = value.match(/#[0-9a-f]{3,6}/gi)!;
			return found.length === 1 ? [found[0], found[0]] : found;
		};
		const background = colors('bg');
		for (const name of ['ink', 'sub', 'accent'])
			colors(name).forEach((color, theme) =>
				expect(contrast(color, background[theme]), `${name} ${color}`).toBeGreaterThanOrEqual(4.5),
			);
	});
});
