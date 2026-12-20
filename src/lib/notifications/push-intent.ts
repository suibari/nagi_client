/**
 * 端末・アカウントごとの「Pushを受け取りたい」意思（NOTIFY-15）。
 * ブラウザの購読はブラウザやOSの都合・ログアウトで消えるので、それとは別に残す。
 */
export type PushIntent = 'on' | 'off';

export const PUSH_INTENT_STORAGE_KEY = 'nagi.push-intent.v1';

function read(): Record<string, PushIntent> {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(PUSH_INTENT_STORAGE_KEY) ?? '{}');
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
		const intents: Record<string, PushIntent> = {};
		for (const [did, value] of Object.entries(parsed)) {
			if (value === 'on' || value === 'off') intents[did] = value;
		}
		return intents;
	} catch {
		return {};
	}
}

function write(intents: Record<string, PushIntent>): void {
	try {
		if (Object.keys(intents).length) {
			localStorage.setItem(PUSH_INTENT_STORAGE_KEY, JSON.stringify(intents));
		} else localStorage.removeItem(PUSH_INTENT_STORAGE_KEY);
	} catch {
		// 保存できない環境では、意思を持たない従来の動作に戻るだけ。
	}
}

/** 記録が無ければ null。意思を持たない端末を勝手に購読しないため、未記録はONとみなさない。 */
export function loadPushIntent(did: string): PushIntent | null {
	return read()[did] ?? null;
}

export function savePushIntent(did: string, intent: PushIntent): void {
	const intents = read();
	if (intents[did] === intent) return;
	write({ ...intents, [did]: intent });
}

/** 設定でPushを切ると、この端末の全アカウントの登録を外すので、意思も全アカウントOFFにする。 */
export function turnOffAllPushIntents(currentDid?: string): void {
	const intents = read();
	for (const did of Object.keys(intents)) intents[did] = 'off';
	if (currentDid) intents[currentDid] = 'off';
	write(intents);
}

/** この端末からアカウントを外したとき（AUTH-11）。 */
export function forgetPushIntent(did: string): void {
	const intents = read();
	if (!(did in intents)) return;
	delete intents[did];
	write(intents);
}
