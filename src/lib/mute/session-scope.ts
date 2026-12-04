import { writable, type Readable } from 'svelte/store';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';

export type MuteSession = Readonly<{ did: string }>;

const scope = writable<MuteSession | null>(null);
let active: OAuthSession | null = null;

// Returning to an earlier session still gets a fresh scope.
session.subscribe((value) => {
	const current = value ?? null;
	if (current === active) return;
	active = current;
	scope.set(current ? { did: current.did } : null);
});

export const muteSession: Readable<MuteSession | null> = { subscribe: scope.subscribe };
