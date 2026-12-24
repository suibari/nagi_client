import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '$lib/oauth/session.svelte';

// PREF-10・PREF-11：機能のスイッチを移し終えた人の書き込みと、space へ書けないときの停止。

const appviewPutPreferences = vi.fn();
const getPreferences = vi.fn();
const putRecord = vi.fn();
const listAllRecords = vi.fn();
const handOffPrivateSpace = vi.fn();
const refreshPrivateStorage = vi.fn();

vi.mock('$lib/api/appview', () => ({
	ApiRequestError: class extends Error {},
	appviewGetBookmarkFolders: vi.fn(),
	appviewPutPreferences,
	getBookmarkStates: vi.fn(),
	getDrafts: vi.fn(),
	getPreferences,
}));
vi.mock('./controller', () => ({ handOffPrivateSpace, refreshPrivateStorage }));
vi.mock('./pds', async (original) => ({
	...(await original<typeof import('./pds')>()),
	putRecord,
	listAllRecords,
	applyWrites: vi.fn(),
	deleteRecord: vi.fn(),
}));

const { session } = await import('$lib/oauth/session.svelte');
const { privateStorage } = await import('./state.svelte');
const { putPreferences } = await import('./writes');
const { SpaceCallError } = await import('./pds');
const { PRIVATE } = await import('./records');

const DID = 'did:plc:owner';
const owner = { did: DID, fetchHandler: vi.fn() } as unknown as OAuthSession;

beforeEach(() => {
	session.set(owner);
	privateStorage.apply(DID, { enabled: true, storage: 'space', settingsStorage: 'space' });
	getPreferences.mockResolvedValue({ featureSwitches: {} });
	appviewPutPreferences.mockResolvedValue({ featureSwitches: {} });
	listAllRecords.mockResolvedValue([]);
});
afterEach(() => {
	vi.clearAllMocks();
	session.set(null);
	privateStorage.clear();
});

describe('feature switches after moving them to the space', () => {
	it('writes the switch to the space and hands off, without sending it to Nagi', async () => {
		putRecord.mockResolvedValue(undefined);
		await putPreferences(owner, { featureSwitches: { autoReaction: false } });
		expect(putRecord).toHaveBeenCalledWith(
			owner,
			expect.objectContaining({ collection: PRIVATE.featureSwitch, rkey: 'autoReaction' }),
		);
		expect(appviewPutPreferences).not.toHaveBeenCalled();
		expect(handOffPrivateSpace).toHaveBeenCalled();
	});

	it('asks Nagi to stop the feature when the space write fails', async () => {
		putRecord.mockRejectedValue(new SpaceCallError(503, undefined, 'down'));
		await putPreferences(owner, { featureSwitches: { activityAnalysis: false } });
		expect(appviewPutPreferences).toHaveBeenCalledWith(
			{ featureSwitches: { activityAnalysis: false } },
			owner,
		);
		expect(refreshPrivateStorage).toHaveBeenCalled();
	});

	it('fails a resume when the space write fails, and does not send it to Nagi', async () => {
		putRecord.mockRejectedValue(new SpaceCallError(503, undefined, 'down'));
		await expect(
			putPreferences(owner, { featureSwitches: { radio: true } }),
		).rejects.toBeInstanceOf(SpaceCallError);
		expect(appviewPutPreferences).not.toHaveBeenCalled();
	});

	it('keeps writing switches to Nagi until they are moved', async () => {
		privateStorage.apply(DID, { enabled: true, storage: 'space', settingsStorage: 'appview' });
		await putPreferences(owner, { featureSwitches: { radio: true } });
		expect(putRecord).not.toHaveBeenCalled();
		expect(appviewPutPreferences).toHaveBeenCalledWith({ featureSwitches: { radio: true } }, owner);
	});
});
