/**
 * 通知を押したときの遷移（NOTIFY-05・AUTH-27）。
 *
 * 既存の画面を document 遷移（client.navigate）させると、そのページで進行中の
 * トークンの更新が途中で終わり、新しいトークンを保存できないまま使い終えた
 * トークンが残る。次回それを送ると再利用の検知でセッションが失効する（#564）。
 * そのため、開いている画面には SPA 遷移を依頼し、応答が無いときだけ
 * 更新の完了を待ってから従来の遷移に落とす。
 * SW とページの両方から使うので、判断だけをここに置く。
 */

export const PUSH_NAVIGATE_MESSAGE = 'nagi:navigate';
export const PUSH_NAVIGATE_ACK = 'nagi:navigate-ack';

/** SPA 遷移の依頼に応答を待つ上限。古い画面・固まった画面では従来の遷移に落とす。 */
export const PUSH_NAVIGATE_ACK_TIMEOUT_MS = 1_000;

/** 従来の遷移に落とす前に、更新の完了を待つ上限。 */
export const PUSH_NAVIGATE_REFRESH_WAIT_MS = 5_000;

/**
 * ライブラリがアカウントごとに取る Web Lock の名前の接頭辞。
 * ロックは更新を含むセッション取得の間ずっと保持される。
 */
export const OAUTH_LOCK_PREFIX = '@atproto-oauth-client-';

type PushClient = {
	focused?: boolean;
	visibilityState?: string;
	postMessage(message: unknown, transfer?: Transferable[]): void;
};

/** 通知を開く画面を選ぶ。見えている画面を優先し、無ければ先頭を使う。 */
export function pickPushClient<T extends PushClient>(clients: readonly T[]): T | undefined {
	return (
		clients.find((client) => client.focused) ??
		clients.find((client) => client.visibilityState === 'visible') ??
		clients[0]
	);
}

/**
 * 開いている画面に SPA 遷移を依頼する。受け付けたら true。
 * 応答が無い・送れないときは false で、呼び出し側が従来の遷移に落とす。
 */
export function requestPushSpaNavigation(
	client: Pick<PushClient, 'postMessage'>,
	target: string,
	timeoutMs: number = PUSH_NAVIGATE_ACK_TIMEOUT_MS,
): Promise<boolean> {
	if (typeof MessageChannel === 'undefined') return Promise.resolve(false);
	return new Promise((resolve) => {
		const channel = new MessageChannel();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const finish = (accepted: boolean) => {
			clearTimeout(timer);
			channel.port1.close();
			resolve(accepted);
		};
		timer = setTimeout(() => finish(false), timeoutMs);
		channel.port1.onmessage = (event: MessageEvent) => {
			if ((event.data as { type?: unknown } | null)?.type === PUSH_NAVIGATE_ACK) finish(true);
		};
		try {
			client.postMessage({ type: PUSH_NAVIGATE_MESSAGE, url: target }, [channel.port2]);
		} catch {
			finish(false);
		}
	});
}

type LockQuery = {
	query(): Promise<{ held?: readonly { name?: string }[] }>;
};

/**
 * 更新の可能性がある取得が終わるまで待つ（AUTH-27）。
 * ロックの有無が分からない環境では待たずに false を返す。
 */
export async function waitForOAuthRefreshLocks(
	locks: LockQuery | undefined,
	timeoutMs: number = PUSH_NAVIGATE_REFRESH_WAIT_MS,
	pollMs = 100,
): Promise<boolean> {
	if (!locks?.query) return false;
	const deadline = Date.now() + timeoutMs;
	for (;;) {
		let held: readonly { name?: string }[] = [];
		try {
			held = (await locks.query()).held ?? [];
		} catch {
			return false;
		}
		if (!held.some((lock) => lock.name?.startsWith(OAUTH_LOCK_PREFIX))) return true;
		const remaining = deadline - Date.now();
		if (remaining <= 0) return false;
		await new Promise((resolve) => setTimeout(resolve, Math.min(pollMs, remaining)));
	}
}

/** 依頼された開き先を、この origin のパスとして受け付けてよいか確かめる。 */
export function pushNavigateTarget(data: unknown, origin: string): string | null {
	const message = data as { type?: unknown; url?: unknown } | null;
	if (message?.type !== PUSH_NAVIGATE_MESSAGE || typeof message.url !== 'string') return null;
	let url: URL;
	try {
		url = new URL(message.url, origin);
	} catch {
		return null;
	}
	if (url.origin !== origin) return null;
	return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * ページ側で SPA 遷移の依頼を受ける。受け付けたら先に応答し、遷移は続けて行う。
 * SPA 遷移に失敗したら fallback（全面遷移）に落とす。
 */
export function handlePushNavigateMessage(
	event: { data: unknown; ports?: readonly { postMessage(message: unknown): void }[] },
	origin: string,
	navigate: (url: string) => Promise<void>,
	fallback: (url: string) => void,
): boolean {
	const target = pushNavigateTarget(event.data, origin);
	if (!target) return false;
	event.ports?.[0]?.postMessage({ type: PUSH_NAVIGATE_ACK });
	void navigate(target).catch(() => fallback(target));
	return true;
}
