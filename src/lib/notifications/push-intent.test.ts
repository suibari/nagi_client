import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	PUSH_INTENT_STORAGE_KEY,
	forgetPushIntent,
	loadPushIntent,
	savePushIntent,
	turnOffAllPushIntents,
} from './push-intent';

const store = new Map<string, string>();

beforeEach(() => {
	store.clear();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => store.set(key, value),
		removeItem: (key: string) => store.delete(key),
	});
});

describe('push intent', () => {
	it('treats an account without a record as having no intent', () => {
		expect(loadPushIntent('did:plc:alice')).toBeNull();
	});

	it('keeps the intent per account', () => {
		savePushIntent('did:plc:alice', 'on');
		savePushIntent('did:plc:bob', 'off');
		expect(loadPushIntent('did:plc:alice')).toBe('on');
		expect(loadPushIntent('did:plc:bob')).toBe('off');
	});

	it('turns every account off when push is turned off on this device', () => {
		savePushIntent('did:plc:alice', 'on');
		savePushIntent('did:plc:bob', 'on');
		turnOffAllPushIntents('did:plc:carol');
		expect(loadPushIntent('did:plc:alice')).toBe('off');
		expect(loadPushIntent('did:plc:bob')).toBe('off');
		expect(loadPushIntent('did:plc:carol')).toBe('off');
	});

	it('forgets only the removed account', () => {
		savePushIntent('did:plc:alice', 'on');
		savePushIntent('did:plc:bob', 'on');
		forgetPushIntent('did:plc:alice');
		expect(loadPushIntent('did:plc:alice')).toBeNull();
		expect(loadPushIntent('did:plc:bob')).toBe('on');
		forgetPushIntent('did:plc:bob');
		expect(store.has(PUSH_INTENT_STORAGE_KEY)).toBe(false);
	});

	it('ignores broken records', () => {
		store.set(PUSH_INTENT_STORAGE_KEY, '{"did:plc:alice":"maybe","did:plc:bob":"on"}');
		expect(loadPushIntent('did:plc:alice')).toBeNull();
		expect(loadPushIntent('did:plc:bob')).toBe('on');
		store.set(PUSH_INTENT_STORAGE_KEY, 'not json');
		expect(loadPushIntent('did:plc:bob')).toBeNull();
	});
});
