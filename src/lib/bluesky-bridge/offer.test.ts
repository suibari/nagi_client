import { beforeEach, describe, expect, it, vi } from 'vitest';
import { blueskyBridgeOffer } from './offer.svelte';

describe('blueskyBridgeOffer（PROFILE-09）', () => {
	beforeEach(() => {
		const storage = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => storage.get(key) ?? null,
			setItem: (key: string, value: string) => storage.set(key, value),
		});
		blueskyBridgeOffer.load(undefined);
	});

	it('記録の無い DID（既存ユーザー・別端末）には出さない', () => {
		blueskyBridgeOffer.load('did:plc:old');
		expect(blueskyBridgeOffer.open).toBe(false);
	});

	it('答えるまでは読み込み直しても出し、答えたら出さない', () => {
		blueskyBridgeOffer.start('did:plc:new');
		expect(blueskyBridgeOffer.open).toBe(true);
		blueskyBridgeOffer.load(undefined);
		blueskyBridgeOffer.load('did:plc:new');
		expect(blueskyBridgeOffer.open).toBe(true);
		blueskyBridgeOffer.answer();
		expect(blueskyBridgeOffer.open).toBe(false);
		blueskyBridgeOffer.load(undefined);
		blueskyBridgeOffer.load('did:plc:new');
		expect(blueskyBridgeOffer.open).toBe(false);
		blueskyBridgeOffer.start('did:plc:new');
		expect(blueskyBridgeOffer.open).toBe(false);
	});
});
