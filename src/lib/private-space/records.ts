/**
 * 非公開データの space（ATproto Spaces の personalspace）のコレクションとレコードキー。
 * AppView（bsky-affirmative-bot）の `packages/nagi-lexicon` と `apps/nagi_appview/src/privateSpace/rkeys.ts`
 * と同じ値でなければならない。食い違うと、AppView が取り込み時に rkey の不一致で弾く。
 */
import type { MuteSubjectType } from '$lib/api/types';
export const PRIVATE_SPACE_TYPE = 'com.suibari.nagi.private';
export const PRIVATE_SPACE_KEY = 'self';

export const PRIVATE = {
	mute: 'com.suibari.nagi.private.mute',
	listMember: 'com.suibari.nagi.private.listMember',
	bookmarkFolder: 'com.suibari.nagi.private.bookmarkFolder',
	bookmark: 'com.suibari.nagi.private.bookmark',
	draft: 'com.suibari.nagi.private.draft',
	languagePreferences: 'com.suibari.nagi.private.languagePreferences',
	moderationPreferences: 'com.suibari.nagi.private.moderationPreferences',
	notificationPreferences: 'com.suibari.nagi.private.notificationPreferences',
	bookmarkPreferences: 'com.suibari.nagi.private.bookmarkPreferences',
	diaryDay: 'com.suibari.nagi.private.diaryDay',
	emojiFavorites: 'com.suibari.nagi.private.emojiFavorites',
	tagFavorites: 'com.suibari.nagi.private.tagFavorites',
	feedTabs: 'com.suibari.nagi.private.feedTabs',
	reaction: 'com.suibari.nagi.private.reaction',
	featureSwitch: 'com.suibari.nagi.private.featureSwitch',
	activityAnalysisPause: 'com.suibari.nagi.private.activityAnalysisPause',
} as const;
export type PrivateCollection = (typeof PRIVATE)[keyof typeof PRIVATE];
export const PRIVATE_COLLECTIONS = Object.values(PRIVATE) as PrivateCollection[];

export const SELF_RKEY = 'self';

export const privateSpaceUri = (did: string) =>
	`at:space/${did}/${PRIVATE_SPACE_TYPE}/${PRIVATE_SPACE_KEY}`;

/** space へ書く1件。value の $type は collection と同じ。 */
export type PrivateRecordWrite = {
	collection: PrivateCollection;
	rkey: string;
	value: Record<string, unknown>;
};

export const record = (
	collection: PrivateCollection,
	rkey: string,
	value: Record<string, unknown>,
): PrivateRecordWrite => ({ collection, rkey, value: { $type: collection, ...value } });

/** 「種別 + U+0000 + 対象」の UTF-8 を SHA-256 にかけた小文字16進。同じ対象は同じレコードになる。 */
async function digest(kind: string, subject: string): Promise<string> {
	const bytes = new TextEncoder().encode(`${kind}\u0000${subject}`);
	const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** subject は正規化済み（actor は DID、tag は # なし小文字）であること。 */
export const muteRkey = (subjectType: MuteSubjectType, subject: string) =>
	digest(subjectType, subject);
export const listMemberRkey = (memberDid: string) => digest('listMember', memberDid);
export const bookmarkRkey = (subjectUri: string) => digest('bookmark', subjectUri);
/** emojiKey は Unicode 絵文字なら NFC 正規化した文字列、カスタム絵文字なら item の URI。 */
export const reactionRkey = (subjectUri: string, emojiKey: string) =>
	digest('reaction', `${subjectUri}\u0000${emojiKey}`);

/** 開始時刻はミリ秒までの ISO 8601（`Date#toISOString`）にそろえてから渡す。 */
export const activityAnalysisPauseRkey = (startedAt: string) =>
	digest('activityAnalysisPause', new Date(startedAt).toISOString());

/** space のレコードの URI（`at:space/...`）。公開 repo の `at://` とは形で見分けられる。 */
export const privateRecordUri = (did: string, collection: PrivateCollection, rkey: string) =>
	`${privateSpaceUri(did)}/${did}/${collection}/${rkey}`;

/** `privateRecordUri` の逆。本人の space のレコードでなければ undefined。 */
export function parsePrivateRecordUri(uri: string, did: string) {
	const prefix = `${privateSpaceUri(did)}/${did}/`;
	if (!uri.startsWith(prefix)) return undefined;
	const [collection, rkey, ...rest] = uri.slice(prefix.length).split('/');
	if (!collection || !rkey || rest.length) return undefined;
	return { collection, rkey };
}
