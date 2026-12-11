/**
 * リスト限定投稿の space（ATproto Spaces の memberspace）。AppView（bsky-affirmative-bot）の
 * `packages/nagi-lexicon` の NAGI_LIST_SPACE_* と同じ値でなければならない。
 */
export const LIST_SPACE_TYPE = 'com.suibari.nagi.listSpace';
export const LIST_SPACE_KEY = 'home';
export const LIST_POST = 'com.suibari.nagi.post';
export const LIST_REACTION = 'com.suibari.nagi.reaction';

export const listSpaceUri = (ownerDid: string) =>
	`at:space/${ownerDid}/${LIST_SPACE_TYPE}/${LIST_SPACE_KEY}`;

export const listRecordUri = (
	ownerDid: string,
	writerDid: string,
	collection: string,
	rkey: string,
) => `${listSpaceUri(ownerDid)}/${writerDid}/${collection}/${rkey}`;

/** リスト space のレコードの URI か。持ち主・書き手・collection・rkey を返す。 */
export function parseListRecordUri(uri: string | undefined) {
	if (!uri) return undefined;
	const parts = uri.split('/');
	if (parts.length !== 7 || parts[0] !== 'at:space') return undefined;
	const [, ownerDid, type, key, writerDid, collection, rkey] = parts;
	if (type !== LIST_SPACE_TYPE || key !== LIST_SPACE_KEY) return undefined;
	if (!ownerDid.startsWith('did:') || !writerDid.startsWith('did:') || !rkey) return undefined;
	return { ownerDid, writerDid, collection, rkey };
}

/** リスト限定のスレッドの持ち主。リスト限定でなければ undefined。 */
export const listThreadOwner = (rootUri: string | undefined) =>
	parseListRecordUri(rootUri)?.ownerDid;
