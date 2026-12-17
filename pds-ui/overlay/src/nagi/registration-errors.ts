import { ApiError } from '../lib/api';

/** 登録の部品は英語の文か、サーバーの文をそのまま返す。表示する文言のキーへ直す。 */
const MESSAGE_KEYS: readonly (readonly [RegExp, string])[] = [
	[/rate|too many/i, 'rateLimited'],
	[/invite code is required/i, 'inviteRequired'],
	[/invite/i, 'inviteInvalid'],
	[/email.*(taken|registered|in use|exists)/i, 'emailTaken'],
	[/email/i, 'emailInvalid'],
	[/at least 8|password.*(short|length)/i, 'passwordLength'],
	[/password/i, 'passwordWeak'],
	[/handle.*(taken|available|in use|exists)/i, 'handleTaken'],
	[/handle/i, 'handleFormat'],
	[/code|token|expired/i, 'codeInvalid'],
];

export function registrationErrorKey(error: unknown): string {
	if (error instanceof ApiError && error.status === 429) return 'nagi.errors.rateLimited';
	const message = error instanceof Error ? error.message : String(error);
	const key = MESSAGE_KEYS.find(([pattern]) => pattern.test(message))?.[1] ?? 'generic';
	return key === 'handleTaken' ? 'nagi.register.handleTaken' : `nagi.errors.${key}`;
}

const HANDLE_NAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;

export const isHandleName = (value: string): boolean =>
	value.length >= 3 && HANDLE_NAME.test(value);
