import { writable } from 'svelte/store';
import { session } from '$lib/oauth/session.svelte';
import { startVisiblePolling } from '$lib/polling';
import { SSO_APPS } from '$lib/sso/links';

const POLL_INTERVAL_MS = 60_000;
export const SPACE_LIVE_URL = `${SSO_APPS.space}/api/live`;

/** 開催中のパブリック Space があれば 1（UI-10）。件数ではない。 */
export const spaceLive = writable(0);

/** 応答が `{ live: true }` のときだけ開催中とみなす。 */
export async function fetchSpaceLive(fetcher: typeof fetch = fetch): Promise<boolean> {
	try {
		const response = await fetcher(SPACE_LIVE_URL, { credentials: 'omit' });
		if (!response.ok) return false;
		const body: unknown = await response.json();
		return typeof body === 'object' && body !== null && (body as { live?: unknown }).live === true;
	} catch {
		return false;
	}
}

export function startSpaceLiveNotice(fetcher: typeof fetch = fetch): () => void {
	let signedIn = false;
	let request = 0;
	async function refresh() {
		if (!signedIn) return;
		const version = ++request;
		const live = await fetchSpaceLive(fetcher);
		if (version === request && signedIn) spaceLive.set(live ? 1 : 0);
	}
	const stopPolling = startVisiblePolling(() => void refresh(), POLL_INTERVAL_MS, {
		onReturn: true,
		when: () => signedIn,
	});
	const unsubscribe = session.subscribe((value) => {
		const next = Boolean(value);
		if (next === signedIn) return;
		signedIn = next;
		request++;
		spaceLive.set(0);
		void refresh();
	});
	return () => {
		unsubscribe();
		stopPolling();
		signedIn = false;
		request++;
		spaceLive.set(0);
	};
}
