import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('emoji size (EMOJI-08)', () => {
	let values: Map<string, string>;
	let attributes: Map<string, string>;
	let listeners: Array<(event: { key: string | null }) => void>;

	beforeEach(() => {
		vi.resetModules();
		values = new Map();
		attributes = new Map();
		listeners = [];
		vi.stubGlobal('window', {
			localStorage: {
				getItem: (key: string) => values.get(key) ?? null,
				setItem: (key: string, value: string) => values.set(key, value),
			},
			addEventListener: (type: string, listener: (event: { key: string | null }) => void) => {
				if (type === 'storage') listeners.push(listener);
			},
		});
		vi.stubGlobal('document', {
			documentElement: {
				setAttribute: (name: string, value: string) => attributes.set(name, value),
				removeAttribute: (name: string) => attributes.delete(name),
			},
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('defaults to small and ignores invalid stored values', async () => {
		values.set('nagi-emoji-size', 'huge');
		const { emojiSize, readEmojiSize } = await import('./emojiSize.svelte');
		expect(readEmojiSize()).toBe('small');
		expect(emojiSize.value).toBe('small');
		expect(emojiSize.pickScale).toBe(1);
	});

	it('saves the choice on this device and marks the root element', async () => {
		const { emojiSize, readEmojiSize } = await import('./emojiSize.svelte');
		emojiSize.set('large');
		expect(values.get('nagi-emoji-size')).toBe('large');
		expect(attributes.get('data-emoji-size')).toBe('large');
		expect(readEmojiSize()).toBe('large');
		expect(emojiSize.pickScale).toBe(2);

		// 小は属性を外し、既存の寸法だけで描く。
		emojiSize.set('small');
		expect(attributes.has('data-emoji-size')).toBe(false);
	});

	it('restores the saved size after reload', async () => {
		values.set('nagi-emoji-size', 'medium');
		const { emojiSize } = await import('./emojiSize.svelte');
		expect(emojiSize.value).toBe('medium');
	});

	it('follows a change made in another tab', async () => {
		const { emojiSize } = await import('./emojiSize.svelte');
		values.set('nagi-emoji-size', 'medium');
		for (const listener of listeners) listener({ key: 'nagi-emoji-size' });
		expect(emojiSize.value).toBe('medium');
		expect(attributes.get('data-emoji-size')).toBe('medium');
	});

	it('keeps the CSS scales in step with the JS scales', async () => {
		const { EMOJI_PICK_SCALE } = await import('./emojiSize.svelte');
		const css = readFileSync('src/routes/styles/components.css', 'utf8');
		for (const size of ['medium', 'large'] as const) {
			const block = css.match(
				new RegExp(`:root\\[data-emoji-size='${size}'\\] \\{([^}]*)\\}`),
			)?.[1];
			const scale = block?.match(/--emoji-pick-scale:\s*([\d.]+)/)?.[1];
			expect(Number(scale)).toBe(EMOJI_PICK_SCALE[size]);
		}
	});
});
