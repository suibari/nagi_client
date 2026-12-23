import { describeFailure, type FailureText } from '$lib/errors/failure-message';
import { authStartServer } from '$lib/errors/failure-server';
import { notifyFailure } from '$lib/errors/failure-notice';
import { m } from '$lib/i18n/i18n.svelte';

/** 権限の更新・追加の開始に失敗したときの文言（AUTH-21）。エラーの欄がある呼び出し元が使う。 */
export const reauthFailure = (error: unknown): FailureText =>
	describeFailure(error, m.reauthLead(), { server: authStartServer });

/** エラーの欄が無い呼び出し元は、画面下の通知に出す（UI-25）。 */
export const notifyReauthFailure = (error: unknown): void =>
	notifyFailure('reauthorize', error, m.reauthLead(), { server: authStartServer });
