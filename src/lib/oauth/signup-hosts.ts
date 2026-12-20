/** Bluesky が提供する PDS 群の共通 OAuth / アカウント作成入口。 */
export const BLUESKY_ENTRYWAY_URL = 'https://bsky.social';
/** Nagi が運営する登録先。 */
export const NAGI_SIGNUP_URL = 'https://pds.nagi.nexus';

export type SignupHost = 'nagi' | 'bluesky';

/** 登録先のOAuthの入口。 */
export const signupHostUrl = (host: SignupHost): string =>
	host === 'nagi' ? NAGI_SIGNUP_URL : BLUESKY_ENTRYWAY_URL;

const AVAILABILITY_TIMEOUT_MS = 2500;

/** 一般登録を受け付けていると確かめられたときだけ true（AUTH-07）。 */
export async function isNagiSignupOpen(fetcher: typeof fetch = fetch): Promise<boolean> {
	try {
		const response = await fetcher(`${NAGI_SIGNUP_URL}/xrpc/com.atproto.server.describeServer`, {
			signal: AbortSignal.timeout(AVAILABILITY_TIMEOUT_MS),
		});
		if (!response.ok) return false;
		const server: unknown = await response.json();
		return (
			typeof server === 'object' &&
			server !== null &&
			'inviteCodeRequired' in server &&
			server.inviteCodeRequired === false
		);
	} catch {
		return false;
	}
}
