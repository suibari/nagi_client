import { TID } from '@atproto/common-web';
import { get } from 'svelte/store';
import { getPrivateList, syncListSpace } from '$lib/api/appview';
import type { EmojiView } from '$lib/api/types';
import { bluemojiRefOf } from '$lib/atproto/bluemoji';
import type { PostDraft } from '$lib/atproto/records';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { call, SpaceCallError } from '$lib/private-space/pds';
import { reactionRkey } from '$lib/private-space/records';
import {
	LIST_POST,
	LIST_REACTION,
	listRecordUri,
	listSpaceUri,
	parseListRecordUri,
} from './records';

/**
 * リスト限定投稿の space への書き込み（POST-14・POST-15・FEED-22・PROFILE-13）。
 *
 * 本文・返信・リアクションは、書く人の PDS から持ち主の space へ書く。公開 repo
 * （com.atproto.repo.*）への書き込みをこのモジュールに足さないこと。
 */

const MEMBER_BATCH = 100;

const now = () => new Date().toISOString();

/** 持ち主の space を作る。既にあれば何もしない。作ったときは true。 */
async function createListSpace(current: OAuthSession): Promise<boolean> {
	try {
		await call(current, 'com.atproto.space.createSpace', {
			body: {
				spaceType: 'com.suibari.nagi.listSpace',
				skey: 'home',
				// 読み書きはメンバーだけ。メンバー一覧も公開しない（入っていることを本人に知らせない）。
				policy: {
					$type: 'com.atproto.memberspace.policy',
					publicRead: false,
					publicWrite: false,
					publishPolicy: false,
					publishMembers: false,
				},
			},
		});
		return true;
	} catch (error) {
		if (error instanceof SpaceCallError && error.code === 'SpaceAlreadyExists') return false;
		throw error;
	}
}

async function listMembers(current: OAuthSession): Promise<string[]> {
	const dids: string[] = [];
	let cursor: string | undefined;
	do {
		const page = await call<{ cursor?: string; members?: Array<{ did?: unknown }> }>(
			current,
			'com.atproto.memberspace.listMembers',
			{ query: { space: listSpaceUri(current.did), limit: '100', ...(cursor ? { cursor } : {}) } },
		);
		const members = page.members ?? [];
		for (const member of members) if (typeof member.did === 'string') dids.push(member.did);
		cursor = members.length ? page.cursor : undefined;
	} while (cursor);
	return dids;
}

export async function putListMembers(current: OAuthSession, dids: string[]): Promise<void> {
	for (let i = 0; i < dids.length; i += MEMBER_BATCH)
		await call(current, 'com.atproto.memberspace.putMembers', {
			body: {
				space: listSpaceUri(current.did),
				members: dids.slice(i, i + MEMBER_BATCH).map((did) => ({ did, read: true, write: true })),
			},
		});
}

export async function removeListMembers(current: OAuthSession, dids: string[]): Promise<void> {
	for (let i = 0; i < dids.length; i += MEMBER_BATCH)
		await call(current, 'com.atproto.memberspace.removeMembers', {
			body: { space: listSpaceUri(current.did), dids: dids.slice(i, i + MEMBER_BATCH) },
		});
}

/** space のメンバーとホームリストの差分。足りない人を足し、外れた人を外す（PROFILE-13）。 */
export function memberDiff(current: string[], wanted: string[], ownerDid: string) {
	const have = new Set(current.filter((did) => did !== ownerDid));
	const want = new Set(wanted.filter((did) => did !== ownerDid));
	return {
		add: [...want].filter((did) => !have.has(did)),
		remove: [...have].filter((did) => !want.has(did)),
	};
}

/**
 * space を用意し、メンバーをホームリストに合わせる。投稿の前に毎回呼ぶ。ホームリストの編集の
 * 反映（mirrorListMember）が失敗していても、ここで追いつく。
 */
export async function reconcileListSpace(current: OAuthSession): Promise<void> {
	const created = await createListSpace(current);
	const wanted = (await getPrivateList()).members.map((member) => member.did);
	if (get(session) !== current) throw new Error('OAuth session changed');
	const { add, remove } = memberDiff(
		created ? [] : await listMembers(current),
		wanted,
		current.did,
	);
	if (add.length) await putListMembers(current, add);
	if (remove.length) await removeListMembers(current, remove);
}

/**
 * ホームリストの1人の出し入れを space のメンバーへ写す。space がまだ無い（リストで投稿したことが無い）
 * 人や、PDS が未対応の人は何もしない。失敗は次の投稿の reconcileListSpace が直す。
 */
export async function mirrorListMember(memberDid: string, included: boolean): Promise<void> {
	const current = get(session);
	if (!current) return;
	try {
		if (included) await putListMembers(current, [memberDid]);
		else await removeListMembers(current, [memberDid]);
	} catch {
		// space が無い・権限が無い・PDS 未対応。投稿の時点で照合し直す。
	}
}

/** AppView に持ち主の space を取り込ませる。失敗しても投稿は成功として扱う（POST-14）。 */
export async function handOffListSpace(current: OAuthSession, ownerDid: string): Promise<void> {
	try {
		const space = listSpaceUri(ownerDid);
		const { token } = await call<{ token: string }>(
			current,
			'com.atproto.space.getDelegationToken',
			{ query: { space } },
		);
		if (get(session) !== current) return;
		await syncListSpace(space, token, current);
	} catch {
		// 次にスレッドを開いたときに依頼し直す。
	}
}

async function putListRecord(
	current: OAuthSession,
	ownerDid: string,
	collection: string,
	rkey: string,
	value: Record<string, unknown>,
): Promise<{ uri: string; cid: string }> {
	const response = await call<{ cid?: string }>(current, 'com.atproto.space.putRecord', {
		body: {
			space: listSpaceUri(ownerDid),
			repo: current.did,
			collection,
			rkey,
			record: { $type: collection, ...value },
		},
	});
	return {
		uri: listRecordUri(ownerDid, current.did, collection, rkey),
		cid: typeof response.cid === 'string' ? response.cid : '',
	};
}

/**
 * リスト限定の投稿・返信を書く。返信は持ち主（スレッドルートの著者）の space へ、新規投稿は
 * 自分の space へ書く。画像・動画・リンクカード・引用は扱わない（blob の配信に認可が無いため）。
 */
export async function createListPost(draft: PostDraft): Promise<{ uri: string; cid: string }> {
	const current = get(session);
	if (!current) throw new Error('Authentication required');
	const ownerDid = draft.reply ? parseListRecordUri(draft.reply.root.uri)?.ownerDid : current.did;
	if (!ownerDid) throw new Error('Reply root is not a list post');
	if (ownerDid === current.did && !draft.reply) await reconcileListSpace(current);
	const created = await putListRecord(current, ownerDid, LIST_POST, TID.nextStr(), {
		text: draft.text,
		facets: draft.facets,
		langs: draft.langs,
		createdAt: draft.createdAt,
		...(draft.botSilent && { botSilent: true }),
		...(draft.silentReply && { silentReply: true }),
		...(draft.replyGate && { replyGate: draft.replyGate }),
		...(draft.reply && { reply: draft.reply }),
		...(draft.labels && { labels: draft.labels }),
	});
	await handOffListSpace(current, ownerDid);
	return created;
}

/** 自分が書いたリスト限定の投稿・返信を消す。 */
export async function deleteListRecord(current: OAuthSession, uri: string): Promise<void> {
	const target = parseListRecordUri(uri);
	if (!target || target.writerDid !== current.did) throw new Error('Not your list record');
	await call(current, 'com.atproto.space.deleteRecord', {
		body: {
			space: listSpaceUri(target.ownerDid),
			repo: current.did,
			collection: target.collection,
			rkey: target.rkey,
		},
	});
	await handOffListSpace(current, target.ownerDid);
}

/** リスト限定投稿へのリアクションを持ち主の space に書く（FEED-22）。 */
export async function createListReaction(
	current: OAuthSession,
	subject: { uri: string; cid: string },
	emoji: string | EmojiView,
): Promise<{ uri: string }> {
	const ownerDid = parseListRecordUri(subject.uri)?.ownerDid;
	if (!ownerDid) throw new Error('Not a list post');
	const custom = typeof emoji === 'string' ? undefined : emoji;
	const text = custom ? custom.name : (emoji as string).normalize('NFC');
	const rkey = await reactionRkey(subject.uri, custom ? custom.uri : text);
	const { uri } = await putListRecord(current, ownerDid, LIST_REACTION, rkey, {
		subject,
		emoji: text,
		...(custom ? { bluemoji: bluemojiRefOf(custom) } : {}),
		createdAt: now(),
	});
	await handOffListSpace(current, ownerDid);
	return { uri };
}
