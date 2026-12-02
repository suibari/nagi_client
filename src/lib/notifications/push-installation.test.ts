import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	clearAllPushInstallations,
	clearPushInstallation,
	createPushInstallation,
	listPushInstallations,
	loadPushInstallation,
	savePushInstallation,
} from './push-installation';

/** push-installation.ts が使う範囲だけを持つ、メモリ上のIndexedDB。 */
function fakeIndexedDB() {
	const data = new Map<IDBValidKey, unknown>();
	const request = <T>(run: () => T, transaction: { oncomplete?: () => void }) => {
		const req: { result?: T; onsuccess?: () => void; onerror?: () => void } = {};
		queueMicrotask(() => {
			req.result = run();
			req.onsuccess?.();
			queueMicrotask(() => transaction.oncomplete?.());
		});
		return req;
	};
	const database = {
		objectStoreNames: { contains: () => true },
		close: () => undefined,
		transaction: () => {
			const transaction: { oncomplete?: () => void; objectStore: () => unknown } = {
				objectStore: () => ({
					get: (key: IDBValidKey) => request(() => data.get(key), transaction),
					getAll: () => request(() => [...data.values()], transaction),
					put: (value: unknown, key: IDBValidKey) =>
						request(() => (data.set(key, value), key), transaction),
					delete: (key: IDBValidKey) => request(() => void data.delete(key), transaction),
					clear: () => request(() => void data.clear(), transaction),
				}),
			};
			return transaction;
		},
	};
	return {
		data,
		open: () => {
			const req: { result: typeof database; onsuccess?: () => void } = { result: database };
			queueMicrotask(() => req.onsuccess?.());
			return req;
		},
	};
}

let idb: ReturnType<typeof fakeIndexedDB>;
beforeEach(() => {
	idb = fakeIndexedDB();
	vi.stubGlobal('indexedDB', idb);
});
afterEach(() => vi.unstubAllGlobals());

describe('createPushInstallation', () => {
	it('creates an unguessable installation-scoped capability', () => {
		const first = createPushInstallation('did:plc:alice');
		const second = createPushInstallation('did:plc:alice');
		expect(first.recipientDid).toBe('did:plc:alice');
		expect(first.installationId).toMatch(/^[0-9a-f-]{36}$/i);
		expect(first.capability).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(first).not.toEqual(second);
	});
});

describe('installations per account', () => {
	it('keeps one installation per account and clears only the one asked for', async () => {
		const alice = createPushInstallation('did:plc:alice');
		const bob = createPushInstallation('did:plc:bob');
		await savePushInstallation(alice);
		await savePushInstallation(bob);
		expect(await loadPushInstallation('did:plc:alice')).toEqual(alice);
		expect(await listPushInstallations()).toHaveLength(2);

		await clearPushInstallation('did:plc:alice');
		expect(await loadPushInstallation('did:plc:alice')).toBeNull();
		expect(await listPushInstallations()).toEqual([bob]);

		await clearAllPushInstallations();
		expect(await listPushInstallations()).toEqual([]);
	});

	it('reads the single installation saved before multiple accounts as that account', async () => {
		const alice = createPushInstallation('did:plc:alice');
		idb.data.set('current', alice);
		expect(await loadPushInstallation('did:plc:alice')).toEqual(alice);
		expect(await loadPushInstallation('did:plc:bob')).toBeNull();
		expect(await listPushInstallations()).toEqual([alice]);

		// 保存し直すとDIDのキーへ移り、旧キーは消える。
		await savePushInstallation(alice);
		expect([...idb.data.keys()]).toEqual(['did:plc:alice']);
	});

	it('keeps the old installation of another account when a different account saves', async () => {
		const alice = createPushInstallation('did:plc:alice');
		idb.data.set('current', alice);
		await savePushInstallation(createPushInstallation('did:plc:bob'));
		expect(await loadPushInstallation('did:plc:alice')).toEqual(alice);
		expect(await listPushInstallations()).toHaveLength(2);
	});
});
