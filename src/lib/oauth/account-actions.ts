import { get } from 'svelte/store';
import { goto } from '$app/navigation';
import { session, setOAuthReturnTo, signOut, switchAccount } from './session.svelte';

/** アカウントのメニュー（AUTH-11）の操作。PCのサブメニューと設定画面で共有する。 */
export async function chooseAccount(did: string): Promise<void> {
	if (get(session)?.did === did) return;
	await switchAccount(did);
}

/** AUTH-13。認可が終わったらホームを開く。 */
export async function addAccount(): Promise<void> {
	setOAuthReturnTo('/');
	await goto('/login');
}

export async function logOutCurrent(): Promise<void> {
	await signOut();
	await goto('/');
}
