export const NAGI_ORIGIN = 'https://nagi.suibari.com';
export const NAGI_CLIENT_ID = `${NAGI_ORIGIN}/client-metadata.json`;
export const NAGI_LOGIN_URL = `${NAGI_ORIGIN}/login`;

/** リスト投稿に使う許可。Tranquil v0.10.0 は対応していない。 */
export const isListPostScope = (scope: string): boolean =>
	scope.startsWith('space:com.suibari.nagi.');

/** クライアントの src/lib/legal/meta.ts の CONTACT_EMAIL と同じ値にする（AUTH-19）。 */
export const CONTACT_EMAIL = 'contact@suibari.com';
