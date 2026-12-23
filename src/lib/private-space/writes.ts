import { get } from 'svelte/store';
import {
	ApiRequestError,
	appviewGetBookmarkFolders,
	appviewPutPreferences,
	getBookmarkStates,
	getDrafts,
	getPreferences,
} from '$lib/api/appview';
import type {
	FeatureSwitches,
	BookmarkFolderView,
	BookmarkFoldersView,
	BookmarkStateView,
	DraftContent,
	DraftView,
	MuteSubjectType,
	PreferencesView,
	PutPreferencesInput,
} from '$lib/api/types';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { preferencesViewCache } from '$lib/preferences/view-cache';
import { normalizeTag } from '$lib/tags';
import { handOffPrivateSpace, refreshPrivateStorage } from './controller';
import { applyWrites, deleteRecord, listAllRecords, putRecord, SpaceCallError } from './pds';
import { featureSwitchWrites } from './settings';
import { privateStorage } from './state.svelte';
import {
	PRIVATE,
	SELF_RKEY,
	bookmarkRkey,
	listMemberRkey,
	muteRkey,
	record,
	type PrivateRecordWrite,
} from './records';

/**
 * 保存先が自分の PDS の人の書き込み（PREF-07）。AppView の書き込み API と同じ戻り値を返し、
 * 呼び出し側（各ストア）は保存先を意識しない。
 *
 * PDS への書き込みが正本で、成功したら AppView へ取り込みを依頼する。依頼の失敗は保存の失敗に
 * しない（handOffPrivateSpace が次の機会に依頼し直す）。読み戻しが要る戻り値は、取り込み後の
 * AppView から作る。
 *
 * AppView の API が入口でしていた上限・存在の確認のうち、取り込み側で守れないもの
 * （下書きの件数、既定フォルダの削除）だけをここで同じエラーにして返す。
 */

const DRAFT_LIMIT = 30;
const BOOKMARK_FOLDER_LIMIT = 100;
const DID = /^did:(plc|web):/;

const invalid = (message: string): never => {
	throw new ApiRequestError(400, 'invalid_request', message);
};

const now = () => new Date().toISOString();

async function afterWrite(current: OAuthSession) {
	await handOffPrivateSpace({ force: true }, current);
}

/**
 * PDS が space の権限不足（403）で断ったら、再認可の案内を出す（AUTH-09）。
 * エラーはそのまま返すので、各ストアは今までどおり表示を巻き戻す。
 */
function guarded<A extends unknown[], R>(run: (current: OAuthSession, ...args: A) => Promise<R>) {
	return async (current: OAuthSession, ...args: A): Promise<R> => {
		try {
			return await run(current, ...args);
		} catch (error) {
			if (get(session) === current && error instanceof SpaceCallError && error.status === 403)
				privateStorage.needsReauth = true;
			throw error;
		}
	};
}

const AT_URI = /^at:\/\/did:[a-z]+:[^/\s]+\/[^/\s]+\/[^/\s]+$/;

async function setMuteImpl(
	current: OAuthSession,
	subjectType: MuteSubjectType,
	subject: string,
	muted: boolean,
) {
	if (subjectType === 'actor') {
		if (!DID.test(subject)) invalid('subject must be a DID');
		if (subject === current.did) invalid('Cannot mute yourself');
	} else if (subjectType === 'tag') {
		subject = normalizeTag(subject);
		if (!subject) invalid('subject must be a hashtag');
	} else if (subjectType === 'post' || subjectType === 'emoji') {
		// 通報時のミュート（MOD-06）。AppView の取り込みと同じく URI を求める。
		if (!AT_URI.test(subject)) invalid('subject must be an AT-URI');
	} else if (subjectType === 'reaction') {
		const [reactor, uri, extra] = subject.split(' ');
		if (!reactor || !DID.test(reactor) || !uri || !AT_URI.test(uri) || extra !== undefined)
			invalid('subject must be "<reactor DID> <post URI>"');
		if (reactor === current.did) invalid('Cannot mute your own reaction');
	} else {
		invalid('Unknown subjectType');
	}
	const rkey = await muteRkey(subjectType, subject);
	if (muted)
		await putRecord(
			current,
			record(PRIVATE.mute, rkey, { subjectType, subject, createdAt: now() }),
		);
	else await deleteRecord(current, PRIVATE.mute, rkey);
	await afterWrite(current);
	return { muted };
}

async function setPrivateListMemberImpl(
	current: OAuthSession,
	memberDid: string,
	included: boolean,
) {
	if (!DID.test(memberDid)) invalid('memberDid must be a DID');
	if (memberDid === current.did) invalid('Cannot add yourself');
	const rkey = await listMemberRkey(memberDid);
	if (included)
		await putRecord(
			current,
			record(PRIVATE.listMember, rkey, { subject: memberDid, createdAt: now() }),
		);
	else await deleteRecord(current, PRIVATE.listMember, rkey);
	await afterWrite(current);
	return { memberDid, included };
}

/** AppView は space へ移った人の既定フォルダを自動で作らないので、無ければここで作る。 */
async function getBookmarkFoldersImpl(
	current: OAuthSession,
	lang: 'ja' | 'en',
): Promise<BookmarkFoldersView> {
	const view = await appviewGetBookmarkFolders(lang, current);
	if (view.folders.some((folder) => folder.isDefault)) return view;
	const at = now();
	await putRecord(
		current,
		record(PRIVATE.bookmarkFolder, crypto.randomUUID(), {
			name: lang === 'en' ? 'Bookmarks' : 'ブックマーク',
			isDefault: true,
			createdAt: at,
			updatedAt: at,
		}),
	);
	await afterWrite(current);
	return appviewGetBookmarkFolders(lang, current);
}

function normalizeFolderName(value: string): string {
	const name = value.trim();
	const length = Array.from(name).length;
	if (length < 1 || length > 80) invalid('name must be between 1 and 80 characters');
	return name;
}

async function putBookmarkFolderImpl(
	current: OAuthSession,
	input: {
		id?: string;
		name: string;
		lang: 'ja' | 'en';
	},
): Promise<BookmarkFolderView> {
	const name = normalizeFolderName(input.name);
	const { folders } = await getBookmarkFoldersImpl(current, input.lang);
	const existing = input.id ? folders.find((folder) => folder.id === input.id) : undefined;
	if (input.id && !existing)
		throw new ApiRequestError(404, 'bookmark_folder_not_found', 'Folder not found');
	if (!existing && folders.length >= BOOKMARK_FOLDER_LIMIT)
		throw new ApiRequestError(
			409,
			'bookmark_folder_limit',
			`Bookmark folders are limited to ${BOOKMARK_FOLDER_LIMIT}`,
		);
	const id = existing?.id ?? crypto.randomUUID();
	const at = now();
	const createdAt = existing?.createdAt ?? at;
	await putRecord(
		current,
		record(PRIVATE.bookmarkFolder, id, {
			name,
			isDefault: existing?.isDefault ?? false,
			createdAt,
			updatedAt: at,
		}),
	);
	await afterWrite(current);
	const after = await appviewGetBookmarkFolders(input.lang, current).catch(() => undefined);
	return (
		after?.folders.find((folder) => folder.id === id) ?? {
			id,
			name,
			isDefault: existing?.isDefault ?? false,
			count: existing?.count ?? 0,
			createdAt,
			updatedAt: at,
		}
	);
}

async function deleteBookmarkFolderImpl(current: OAuthSession, id: string) {
	const folders = await appviewGetBookmarkFolders('ja', current);
	const folder = folders.folders.find((item) => item.id === id);
	if (!folder) throw new ApiRequestError(404, 'bookmark_folder_not_found', 'Folder not found');
	if (folder.isDefault)
		throw new ApiRequestError(
			409,
			'default_bookmark_folder',
			'The default folder cannot be deleted',
		);
	// AppView ではフォルダを消すと中のブックマークも消えた（cascade）。space でも同じにする。
	const inside = (await listAllRecords(current, PRIVATE.bookmark)).filter(
		(item) => item.value.folder === id,
	);
	await applyWrites(current, [
		...inside.map((item) => ({
			op: 'delete' as const,
			collection: PRIVATE.bookmark,
			rkey: item.rkey,
		})),
		{ op: 'delete', collection: PRIVATE.bookmarkFolder, rkey: id },
	]);
	await afterWrite(current);
	return { deleted: true as const };
}

/** 既に保存済みなら、AppView と同じくフォルダを動かさずに今の状態を返す。 */
async function putBookmarkImpl(
	current: OAuthSession,
	folderId: string,
	subjectUri: string,
): Promise<BookmarkStateView> {
	const { states } = await getBookmarkStates([subjectUri], current);
	const existing = states.find((state) => state.subjectUri === subjectUri && state.folderId);
	const at = now();
	if (!existing)
		await putRecord(
			current,
			record(PRIVATE.bookmark, await bookmarkRkey(subjectUri), {
				folder: folderId,
				subject: subjectUri,
				createdAt: at,
			}),
		);
	// AppView の putBookmark と同じく、最後に使ったフォルダも更新する。
	await putRecord(
		current,
		record(PRIVATE.bookmarkPreferences, SELF_RKEY, {
			lastFolder: existing?.folderId ?? folderId,
			updatedAt: at,
		}),
	);
	await afterWrite(current);
	return existing ?? { subjectUri, folderId, createdAt: at };
}

async function deleteBookmarkImpl(current: OAuthSession, subjectUri: string) {
	await deleteRecord(current, PRIVATE.bookmark, await bookmarkRkey(subjectUri));
	await afterWrite(current);
	return { deleted: true as const };
}

async function putDraftImpl(
	current: OAuthSession,
	input: {
		id: string;
		content: DraftContent;
		createdAt: string;
		updatedAt: string;
	},
): Promise<DraftView> {
	const { drafts } = await getDrafts(current);
	if (!drafts.some((draft) => draft.id === input.id) && drafts.length >= DRAFT_LIMIT)
		throw new ApiRequestError(409, 'draft_limit', `Drafts are limited to ${DRAFT_LIMIT}`);
	await putRecord(
		current,
		record(PRIVATE.draft, input.id, {
			content: input.content,
			createdAt: input.createdAt,
			updatedAt: input.updatedAt,
		}),
	);
	await afterWrite(current);
	return { id: input.id, ...input.content, createdAt: input.createdAt, updatedAt: input.updatedAt };
}

async function deleteDraftImpl(current: OAuthSession, id: string) {
	await deleteRecord(current, PRIVATE.draft, id);
	await afterWrite(current);
	return { deleted: true as const };
}

/** putPreferences のうち space へ移る項目。残りは移行後も AppView が正本。 */
const MOVED_FIELDS = [
	'emojiFavorites',
	'emojiFavoritesUpdatedAt',
	'feedTabs',
	'feedTabsUpdatedAt',
	'tagFavorites',
	'tagFavoritesUpdatedAt',
	'languagePreferences',
	'languagePreferencesUpdatedAt',
	'moderationPreferences',
	'moderationPreferencesUpdatedAt',
	'notificationPreferences',
	'notificationPreferencesUpdatedAt',
	'lastBookmarkFolderId',
	'lastBookmarkFolderUpdatedAt',
	'diaryDay',
] as const satisfies readonly (keyof PutPreferencesInput)[];

export function splitPreferences(input: PutPreferencesInput) {
	const moved: PutPreferencesInput = {};
	const rest: PutPreferencesInput = {};
	for (const [key, value] of Object.entries(input) as [keyof PutPreferencesInput, unknown][]) {
		if (value === undefined) continue;
		if ((MOVED_FIELDS as readonly string[]).includes(key))
			(moved as Record<string, unknown>)[key] = value;
		else (rest as Record<string, unknown>)[key] = value;
	}
	return { moved, rest };
}

const newer = (incoming: string | undefined, stored: string | undefined) =>
	Boolean(incoming) && (!stored || Date.parse(incoming!) > Date.parse(stored));

/**
 * 移る項目を space のレコードにする。AppView の putPreferences と同じく、保存済みより古い
 * 更新は書かない（PREF-02・PREF-03 の後勝ち）。
 */
export function preferenceRecords(
	moved: PutPreferencesInput,
	current: PreferencesView,
	at: string,
): PrivateRecordWrite[] {
	const writes: PrivateRecordWrite[] = [];
	if (moved.emojiFavorites && newer(moved.emojiFavoritesUpdatedAt, current.emojiFavoritesUpdatedAt))
		writes.push(
			record(PRIVATE.emojiFavorites, SELF_RKEY, {
				choices: moved.emojiFavorites,
				updatedAt: moved.emojiFavoritesUpdatedAt,
			}),
		);
	if (moved.feedTabs && newer(moved.feedTabsUpdatedAt, current.feedTabsUpdatedAt))
		writes.push(
			record(PRIVATE.feedTabs, SELF_RKEY, {
				tabs: moved.feedTabs,
				updatedAt: moved.feedTabsUpdatedAt,
			}),
		);
	if (moved.tagFavorites && newer(moved.tagFavoritesUpdatedAt, current.tagFavoritesUpdatedAt))
		writes.push(
			record(PRIVATE.tagFavorites, SELF_RKEY, {
				tags: moved.tagFavorites.map(normalizeTag).filter(Boolean),
				updatedAt: moved.tagFavoritesUpdatedAt,
			}),
		);
	if (
		moved.languagePreferences &&
		newer(moved.languagePreferencesUpdatedAt, current.languagePreferencesUpdatedAt)
	)
		writes.push(
			record(PRIVATE.languagePreferences, SELF_RKEY, {
				preferences: moved.languagePreferences,
				updatedAt: moved.languagePreferencesUpdatedAt,
			}),
		);
	if (
		moved.moderationPreferences &&
		newer(moved.moderationPreferencesUpdatedAt, current.moderationPreferencesUpdatedAt)
	)
		writes.push(
			record(PRIVATE.moderationPreferences, SELF_RKEY, {
				preferences: moved.moderationPreferences,
				updatedAt: moved.moderationPreferencesUpdatedAt,
			}),
		);
	if (
		moved.notificationPreferences &&
		newer(moved.notificationPreferencesUpdatedAt, current.notificationPreferencesUpdatedAt)
	)
		writes.push(
			record(PRIVATE.notificationPreferences, SELF_RKEY, {
				preferences: moved.notificationPreferences,
				updatedAt: moved.notificationPreferencesUpdatedAt,
			}),
		);
	if (
		moved.lastBookmarkFolderId !== undefined &&
		newer(moved.lastBookmarkFolderUpdatedAt, current.lastBookmarkFolderUpdatedAt)
	)
		writes.push(
			record(PRIVATE.bookmarkPreferences, SELF_RKEY, {
				...(moved.lastBookmarkFolderId ? { lastFolder: moved.lastBookmarkFolderId } : {}),
				updatedAt: moved.lastBookmarkFolderUpdatedAt,
			}),
		);
	if (moved.diaryDay) {
		// 送った項目だけを変える（PutPreferencesInput.diaryDay の意味）。timezone: null は自動に戻す。
		const timezone =
			moved.diaryDay.timezone !== undefined
				? moved.diaryDay.timezone
				: (current.diaryDay?.manualTimezone ?? null);
		const startHour = moved.diaryDay.startHour ?? current.diaryDay?.startHour;
		writes.push(
			record(PRIVATE.diaryDay, SELF_RKEY, {
				...(timezone ? { timezone } : {}),
				...(startHour !== undefined ? { startHour } : {}),
				updatedAt: at,
			}),
		);
	}
	return writes;
}

/**
 * 機能のスイッチを space へ書く（PREF-10・PREF-11）。space へ書けなかったときは、止める（false）だけを AppView へ送る。
 * AppView は止めた状態を space に反映されるまで優先するので、PDS の不調でも止めるのは押した瞬間に効く。
 * 再開（true）を含む変更は、space へ書けなければ失敗として返す（AppView は 409 で断る）。
 */
async function putFeatureSwitchesToSpace(current: OAuthSession, changes: Partial<FeatureSwitches>) {
	const at = now();
	try {
		const pauses =
			changes.activityAnalysis === true
				? await listAllRecords(current, PRIVATE.activityAnalysisPause)
				: [];
		const writes = await featureSwitchWrites(
			changes,
			pauses,
			privateStorage.pendingFeatureOffs,
			at,
		);
		for (const write of writes) await putRecord(current, write);
		return true;
	} catch (error) {
		if (get(session) === current && error instanceof SpaceCallError && error.status === 403)
			privateStorage.needsReauth = true;
		if (Object.values(changes).some((enabled) => enabled !== false)) throw error;
		console.warn('[private-space] feature switch write failed; asking Nagi to stop it');
		await appviewPutPreferences({ featureSwitches: changes }, current);
		return false;
	}
}

async function putPreferencesImpl(
	current: OAuthSession,
	input: PutPreferencesInput,
): Promise<PreferencesView> {
	if (input.featureSwitches && privateStorage.settingsInSpace(current.did)) {
		const { featureSwitches, ...others } = input;
		preferencesViewCache.invalidate(current);
		const written = await putFeatureSwitchesToSpace(current, featureSwitches);
		const hasOthers = Object.values(others).some((value) => value !== undefined);
		if (hasOthers) await putPreferencesImpl(current, others);
		if (written) await afterWrite(current);
		// 受け付けた OFF（space へ書き直す分）を読み直す。
		else await refreshPrivateStorage();
		preferencesViewCache.invalidate(current);
		return getPreferences(current);
	}
	const { moved, rest } = splitPreferences(input);
	if (!Object.keys(moved).length) return appviewPutPreferences(input, current);
	const stored = await getPreferences(current);
	const writes = preferenceRecords(moved, stored, now());
	preferencesViewCache.invalidate(current);
	for (const write of writes) await putRecord(current, write);
	if (Object.keys(rest).length) await appviewPutPreferences(rest, current);
	if (writes.length) await afterWrite(current);
	// 書き込みの途中で始まった取得は、取り込み前の値かもしれない。
	preferencesViewCache.invalidate(current);
	// 送った値ではなく取り込み後の確定値を返す（AppView の putPreferences と同じ）。
	return getPreferences(current);
}

export const setMute = guarded(setMuteImpl);
export const setPrivateListMember = guarded(setPrivateListMemberImpl);
export const getBookmarkFolders = guarded(getBookmarkFoldersImpl);
export const putBookmarkFolder = guarded(putBookmarkFolderImpl);
export const deleteBookmarkFolder = guarded(deleteBookmarkFolderImpl);
export const putBookmark = guarded(putBookmarkImpl);
export const deleteBookmark = guarded(deleteBookmarkImpl);
export const putDraft = guarded(putDraftImpl);
export const deleteDraft = guarded(deleteDraftImpl);
export const putPreferences = guarded(putPreferencesImpl);
