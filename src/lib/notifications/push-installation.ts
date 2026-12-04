export interface PushInstallationCredential {
	installationId: string;
	capability: string;
	recipientDid: string;
}

const DB_NAME = 'nagi-push-installation';
const STORE_NAME = 'credentials';
const LEGACY_KEY = 'current';

function openDatabase(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, 1);
		request.onupgradeneeded = () => {
			if (!request.result.objectStoreNames.contains(STORE_NAME)) {
				request.result.createObjectStore(STORE_NAME);
			}
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('Push credential database failed'));
	});
}

async function withStore<T>(
	mode: IDBTransactionMode,
	operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
	const database = await openDatabase();
	try {
		return await new Promise<T>((resolve, reject) => {
			const transaction = database.transaction(STORE_NAME, mode);
			const request = operation(transaction.objectStore(STORE_NAME));
			let result: T;
			request.onsuccess = () => {
				result = request.result;
			};
			request.onerror = () =>
				reject(request.error ?? new Error('Push credential operation failed'));
			transaction.oncomplete = () => resolve(result);
			transaction.onabort = () =>
				reject(transaction.error ?? new Error('Push credential transaction aborted'));
			transaction.onerror = () =>
				reject(transaction.error ?? new Error('Push credential transaction failed'));
		});
	} finally {
		database.close();
	}
}

function isCredential(value: unknown): value is PushInstallationCredential {
	const item = value as Partial<PushInstallationCredential> | undefined;
	return (
		typeof item?.installationId === 'string' &&
		typeof item.capability === 'string' &&
		typeof item.recipientDid === 'string'
	);
}

/**
 * この端末のinstallationを全アカウント分返す（NOTIFY-10）。アカウントごとにDIDをキーに保存する。
 * 複数アカウント対応前は `current` に1件だけ置いていたので、それも同じDIDの分として読む。
 */
export async function listPushInstallations(): Promise<PushInstallationCredential[]> {
	if (typeof indexedDB === 'undefined') return [];
	const values = await withStore<unknown[]>('readonly', (store) => store.getAll());
	const byDid = new Map<string, PushInstallationCredential>();
	for (const value of values) {
		if (isCredential(value) && !byDid.has(value.recipientDid)) byDid.set(value.recipientDid, value);
	}
	return [...byDid.values()];
}

export async function loadPushInstallation(
	recipientDid: string,
): Promise<PushInstallationCredential | null> {
	if (typeof indexedDB === 'undefined') return null;
	const value = await withStore<unknown>('readonly', (store) => store.get(recipientDid));
	if (isCredential(value)) return value;
	const legacy = await withStore<unknown>('readonly', (store) => store.get(LEGACY_KEY));
	return isCredential(legacy) && legacy.recipientDid === recipientDid ? legacy : null;
}

export async function savePushInstallation(credential: PushInstallationCredential): Promise<void> {
	await withStore<IDBValidKey>('readwrite', (store) =>
		store.put(credential, credential.recipientDid),
	);
	await clearLegacy(credential.recipientDid);
}

export async function clearPushInstallation(recipientDid: string): Promise<void> {
	if (typeof indexedDB === 'undefined') return;
	await withStore<undefined>('readwrite', (store) => store.delete(recipientDid));
	await clearLegacy(recipientDid);
}

export async function clearAllPushInstallations(): Promise<void> {
	if (typeof indexedDB === 'undefined') return;
	await withStore<undefined>('readwrite', (store) => store.clear());
}

async function clearLegacy(recipientDid: string): Promise<void> {
	const legacy = await withStore<unknown>('readonly', (store) => store.get(LEGACY_KEY));
	if (isCredential(legacy) && legacy.recipientDid !== recipientDid) return;
	await withStore<undefined>('readwrite', (store) => store.delete(LEGACY_KEY));
}

function base64Url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function createPushInstallation(recipientDid: string): PushInstallationCredential {
	const capabilityBytes = crypto.getRandomValues(new Uint8Array(32));
	return {
		installationId: crypto.randomUUID(),
		capability: base64Url(capabilityBytes),
		recipientDid,
	};
}
