import { describe, expect, it } from 'vitest';
import { composeIntentPath, composeIntentText, redactComposeIntentUrl } from './intent';

const text = (query: string) => composeIntentText(new URLSearchParams(query));
const query = (values: Record<string, string>) =>
	composeIntentText(new URLSearchParams(Object.entries(values)));

describe('compose intent', () => {
	it('decodes text with line breaks, symbols and emoji', () => {
		const body = '1行目\n2行目 & 100% #タグ 🌱\nhttps://example.com/?a=1&b=2';
		expect(text(`?text=${encodeURIComponent(body)}`)).toBe(body);
		expect(text('?text=a%0D%0Ab')).toBe('a\nb');
	});
	it('puts url on the next line unless the text already has it', () => {
		const url = 'https://example.com/a';
		expect(query({ text: '文面', url })).toBe(`文面\n${url}`);
		expect(query({ text: `見てください！${url}`, url })).toBe(`見てください！${url}`);
		expect(query({ text: `See ${url}.`, url })).toBe(`See ${url}.`);
		expect(query({ text: `${url}/b`, url })).toBe(`${url}/b\n${url}`);
		expect(query({ url })).toBe(url);
	});
	it('treats missing and blank values as empty', () => {
		expect(text('')).toBe('');
		expect(text('?text=%20%0A&url=')).toBe('');
		expect(composeIntentPath('')).toBe('/compose');
	});
	it('restores the same text from the login return path', () => {
		const body = '改行\nと & + % # 🌱 https://example.com/?a=1&b=2';
		const path = composeIntentPath(body);
		expect(path.startsWith('/compose?text=')).toBe(true);
		expect(composeIntentText(new URL(path, 'https://nagi.example').searchParams)).toBe(body);
	});
	it('removes the shared text from analytics without touching other pages', () => {
		const event = {
			type: 'pageview',
			url: 'https://nagi.suibari.com/compose?text=secret',
		} as const;
		expect(redactComposeIntentUrl(event).url).toBe('https://nagi.suibari.com/compose');
		const other = { type: 'pageview', url: 'https://nagi.suibari.com/search?q=a' } as const;
		expect(redactComposeIntentUrl(other)).toBe(other);
	});
});
