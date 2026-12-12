import { get } from 'svelte/store';
import type { EmojiView } from '$lib/api/types';
import { bluemojiRefOf } from '$lib/atproto/bluemoji';
import { createReaction, deleteRecord as deletePublicRecord } from '$lib/atproto/records';
import { createListReaction, deleteListRecord } from '$lib/list-space/pds';
import { parseListRecordUri } from '$lib/list-space/records';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { handOffPrivateSpace, loadPrivateStorage } from './controller';
import { deleteRecord, putRecord, SpaceCallError } from './pds';
import { PRIVATE, parsePrivateRecordUri, privateRecordUri, reactionRkey, record } from './records';
import { privateStorage } from './state.svelte';

/**
 * リアクションの書き先（FEED-19）と、space のリアクションの作成・取り消し（FEED-20）。
 * 公開 repo への書き込みは呼び出し側（atproto/records.ts）が持つ。
 */

const PUBLIC_REACTION = 'com.suibari.nagi.reaction';

export type ReactionDestination = 'space' | 'public' | 'migrating';

/** 移行中で送れない。呼び出し側は表示を巻き戻して知らせる。 */
export class ReactionMigratingError extends Error {
	constructor() {
		super('Private storage is migrating');
		this.name = 'ReactionMigratingError';
	}
}

/**
 * FEED-19: 保存先を確認できた場合だけ公開 repo へ書ける。
 */
export async function reactionDestination(current: OAuthSession): Promise<ReactionDestination> {
	if (privateStorage.did !== current.did || !privateStorage.loaded)
		await loadPrivateStorage(current.did);
	if (get(session) !== current) throw new Error('OAuth session changed');
	if (privateStorage.did === current.did && privateStorage.loaded) {
		if (privateStorage.mode === 'space') return 'space';
		if (privateStorage.mode === 'migrating') return 'migrating';
		if (privateStorage.mode === 'appview') return 'public';
	}
	throw new Error('Private storage status is unavailable');
}

const markReauth = (current: OAuthSession, error: unknown) => {
	if (get(session) === current && error instanceof SpaceCallError && error.status === 403)
		privateStorage.needsReauth = true;
};

export async function createSpaceReaction(
	current: OAuthSession,
	subject: { uri: string; cid: string },
	emoji: string | EmojiView,
): Promise<{ uri: string }> {
	const custom = typeof emoji === 'string' ? undefined : emoji;
	const text = custom ? custom.name : (emoji as string).normalize('NFC');
	const rkey = await reactionRkey(subject.uri, custom ? custom.uri : text);
	try {
		await putRecord(
			current,
			record(PRIVATE.reaction, rkey, {
				subject,
				emoji: text,
				...(custom ? { bluemoji: bluemojiRefOf(custom) } : {}),
				createdAt: new Date().toISOString(),
			}),
		);
	} catch (error) {
		markReauth(current, error);
		throw error;
	}
	await handOffPrivateSpace({ force: true }, current);
	return { uri: privateRecordUri(current.did, PRIVATE.reaction, rkey) };
}

/** space のリアクションの URI なら消して true。公開 repo のものなら何もせず false。 */
export async function deleteSpaceReaction(current: OAuthSession, uri: string): Promise<boolean> {
	const target = parsePrivateRecordUri(uri, current.did);
	if (!target) return false;
	if (target.collection !== PRIVATE.reaction) throw new Error('Not a reaction record');
	try {
		await deleteRecord(current, PRIVATE.reaction, target.rkey);
	} catch (error) {
		markReauth(current, error);
		throw error;
	}
	await handOffPrivateSpace({ force: true, anyStorage: true }, current);
	return true;
}

/** リアクションを書き先へ送る（FEED-19）。返す uri は取り消しに使う。 */
export async function sendReaction(
	subject: { uri: string; cid: string },
	emoji: string | EmojiView,
): Promise<{ uri: string }> {
	const current = get(session);
	if (!current) throw new Error('Authentication required');
	// リスト限定投稿へのリアクションは、保存先によらず持ち主の space に置く（FEED-22）。
	if (parseListRecordUri(subject.uri)) return createListReaction(current, subject, emoji);
	const destination = await reactionDestination(current);
	if (destination === 'migrating') throw new ReactionMigratingError();
	if (destination === 'space') return createSpaceReaction(current, subject, emoji);
	const response = await createReaction(subject, emoji);
	return { uri: response.data.uri };
}

/** リアクションを、置かれている場所から消す（FEED-20）。保存先は見ない。 */
export async function withdrawReaction(uri: string): Promise<void> {
	const current = get(session);
	if (!current) throw new Error('Authentication required');
	if (parseListRecordUri(uri)) {
		await deleteListRecord(current, uri);
		return;
	}
	if (uri.startsWith('at:space/')) {
		if (!(await deleteSpaceReaction(current, uri))) throw new Error('Not your reaction');
		return;
	}
	const rkey = uri.split('/').pop();
	if (!rkey) throw new Error('Invalid reaction URI');
	await deletePublicRecord(PUBLIC_REACTION, rkey);
}
