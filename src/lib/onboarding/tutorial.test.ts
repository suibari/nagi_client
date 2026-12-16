import { beforeEach, describe, expect, it, vi } from 'vitest';
import { welcomeTutorial } from './tutorial.svelte';

const storage = new Map<string, string>();
beforeEach(() => {
	storage.clear();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
	});
	welcomeTutorial.load(undefined);
});

describe('設定からの開き直し（PROFILE-03）', () => {
	it('記録の無い人は、記録を作らずに開ける', () => {
		welcomeTutorial.load('did:plc:old');
		expect(welcomeTutorial.open).toBe(false);
		welcomeTutorial.show();
		expect(welcomeTutorial.open).toBe(true);
		welcomeTutorial.close();
		for (const task of ['post', 'reaction', 'mood'] as const) welcomeTutorial.markDone(task);
		expect(welcomeTutorial.open).toBe(false);
		expect(welcomeTutorial.showEntry).toBe(false);
		expect(storage.size).toBe(0);
	});

	it('入口を消した人が開いても、入口は消えたまま', () => {
		welcomeTutorial.start('did:plc:new');
		welcomeTutorial.dismiss();
		welcomeTutorial.show();
		expect(welcomeTutorial.open).toBe(true);
		expect(welcomeTutorial.showEntry).toBe(false);
	});
});
