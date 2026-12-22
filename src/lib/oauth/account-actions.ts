import { get } from 'svelte/store';
import { goto } from '$app/navigation';
import { describeFailure, type ErrorText } from '$lib/errors/failure-message';
import { authStartServer } from '$lib/errors/failure-server';
import { m } from '$lib/i18n/i18n.svelte';
import {
	isAuthNavigationCancelled,
	session,
	setOAuthReturnTo,
	signOut,
	switchAccount,
} from './session.svelte';

/** アカウントのメニュー（AUTH-11）の操作。PCのサブメニューと設定画面で共有する。 */
export async function chooseAccount(did: string): Promise<void> {
	if (get(session)?.did === did) return;
	await switchAccount(did);
}

/** AUTH-12: 切り替えの失敗。復元か、そのアカウントの認可の開始に失敗している（UI-24）。 */
export function accountSwitchFailure(error: unknown): ErrorText {
	const lead = m.accountSwitchLead();
	return isAuthNavigationCancelled(error)
		? m.failureRetry({ lead })
		: describeFailure(error, lead, { server: authStartServer });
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
