/**
 * 本人の非公開データの保存先（PREF-04）。AppView の getPrivateSpaceStatus をそのまま映す。
 * appview.ts が書き込みの振り分けに読むので、このモジュールは appview.ts を import しない。
 */
export type PrivateStorageMode = 'appview' | 'migrating' | 'space';

export type PrivateSpaceStatus = {
	enabled: boolean;
	storage: PrivateStorageMode;
	space?: string;
	changedAt?: string;
	syncedAt?: string;
};

class PrivateStorage {
	/** 状態を読めた DID。別の人の状態で振り分けないよう、書き込み時に照合する。 */
	did = $state<string | undefined>(undefined);
	mode = $state<PrivateStorageMode>('appview');
	enabled = $state(false);
	changedAt = $state<string | undefined>(undefined);
	syncedAt = $state<string | undefined>(undefined);
	loaded = $state(false);
	/** このセッションに space の権限が無く、PDS への書き込みが断られた（AUTH-09）。 */
	needsReauth = $state(false);

	apply(did: string, status: PrivateSpaceStatus) {
		this.did = did;
		this.mode = status.storage;
		this.enabled = status.enabled;
		this.changedAt = status.changedAt;
		this.syncedAt = status.syncedAt;
		this.loaded = true;
	}

	clear() {
		this.did = undefined;
		this.mode = 'appview';
		this.enabled = false;
		this.changedAt = undefined;
		this.syncedAt = undefined;
		this.loaded = false;
		this.needsReauth = false;
	}

	/** その人の保存先が自分の PDS か。状態を読めていない人は Nagi 保存として扱う。 */
	isSpace(did: string | undefined) {
		return Boolean(did) && this.did === did && this.mode === 'space';
	}
}

export const privateStorage = new PrivateStorage();
