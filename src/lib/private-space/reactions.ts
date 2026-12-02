import { get } from 'svelte/store';
import type { EmojiView } from '$lib/api/types';
import { bluemojiRefOf } from '$lib/atproto/bluemoji';
import { createReaction, deleteRecord as deletePublicRecord } from '$lib/atproto/records';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { handOffPrivateSpace, loadPrivateStorage } from './controller';
import { deleteRecord, putRecord, SpaceCallError } from './pds';
import { rememberedPrivateSpaceAccounts } from './remembered';
import { PRIVATE, parsePrivateRecordUri, privateRecordUri, reactionRkey, record } from './records';
import { privateStorage } from './state.svelte';

/**
 * リアクションの書き先（FEED-13）と、space のリアクションの作成・取り消し（FEED-14）。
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
 * 保存先から書き先を決める。保存先を読めていなければ一度読み直す。それでも読めないとき、
 * この端末で自分の PDS へ移したと覚えている人は、公開へ書かずに失敗させる。
 */
export async function reactionDestination(current: OAuthSession): Promise<ReactionDestination> {
	if (privateStorage.did !== current.did || !privateStorage.loaded)
		await loadPrivateStorage(current.did);
	if (get(session) !== current) throw new Error('OAuth session changed');
	if (privateStorage.did === current.did && privateStorage.loaded) {
		if (privateStorage.mode === 'space') return 'space';
		if (privateStorage.mode === 'migrating') return 'migrating';
		return 'public';
	}
	if (rememberedPrivateSpaceAccounts().includes(current.did))
		throw new Error('Private storage status is unavailable');
	return 'public';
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

/** リアクションを書き先へ送る（FEED-13）。返す uri は取り消しに使う。 */
export async function sendReaction(
	subject: { uri: string; cid: string },
	emoji: string | EmojiView,
): Promise<{ uri: string }> {
	const current = get(session);
	if (!current) throw new Error('Authentication required');
	const destination = await reactionDestination(current);
	if (destination === 'migrating') throw new ReactionMigratingError();
	if (destination === 'space') return createSpaceReaction(current, subject, emoji);
	const response = await createReaction(subject, emoji);
	return { uri: response.data.uri };
}

/** リアクションを、置かれている場所から消す（FEED-14）。保存先は見ない。 */
export async function withdrawReaction(uri: string): Promise<void> {
	const current = get(session);
	if (!current) throw new Error('Authentication required');
	if (uri.startsWith('at:space/')) {
		if (!(await deleteSpaceReaction(current, uri))) throw new Error('Not your reaction');
		return;
	}
	const rkey = uri.split('/').pop();
	if (!rkey) throw new Error('Invalid reaction URI');
	await deletePublicRecord(PUBLIC_REACTION, rkey);
}
