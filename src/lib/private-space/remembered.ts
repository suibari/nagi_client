const KEY = 'nagi-private-space-accounts';

export function rememberedPrivateSpaceAccounts(): string[] {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
		return Array.isArray(value)
			? value.filter((did): did is string => typeof did === 'string')
			: [];
	} catch {
		return [];
	}
}

export function rememberPrivateSpace(did: string, enabled: boolean): void {
	const accounts = new Set(rememberedPrivateSpaceAccounts());
	if (accounts.has(did) === enabled) return;
	if (enabled) accounts.add(did);
	else accounts.delete(did);
	try {
		localStorage.setItem(KEY, JSON.stringify([...accounts]));
	} catch {
		// AUTH-09: AppView status remains authoritative.
	}
}
