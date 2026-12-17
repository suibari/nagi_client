/** 求められた許可（scope）を、平易な説明のキーへまとめる。実際に求められたものだけを返す。 */
const GROUPS = [
	['records', /^repo:com\.suibari\.nagi\b/],
	['media', /^(blob:|rpc:com\.atproto\.repo\.uploadBlob\b)/],
	['features', /^(include|rpc|space):com\.suibari\.nagi\b/],
	['blog', /^repo:(site\.standard|com\.suibari\.trilinesat)\b/],
	['bluesky', /^(repo|rpc|include):(app|chat)\.bsky\b/],
	['emoji', /^repo:blue\.moji\b/],
	['report', /^rpc:com\.atproto\.moderation\.createReport\b/],
] as const;

export function summarizeScopes(scopes: readonly string[]): string[] {
	const asked = scopes.filter((scope) => scope !== 'atproto');
	const keys: string[] = GROUPS.filter(([, pattern]) =>
		asked.some((scope) => pattern.test(scope)),
	).map(([key]) => key);
	// 言い表せない許可を、黙って省かない。
	const unexplained = asked.some((scope) => !GROUPS.some(([, pattern]) => pattern.test(scope)));
	return unexplained ? [...keys, 'other'] : keys;
}
