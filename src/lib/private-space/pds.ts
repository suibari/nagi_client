import { parseRetryAfter } from '$lib/api/rate-limit';
import type { OAuthSession } from '$lib/oauth/session.svelte';
import {
	PRIVATE,
	PRIVATE_SPACE_KEY,
	PRIVATE_SPACE_TYPE,
	privateSpaceUri,
	type PrivateCollection,
	type PrivateRecordWrite,
} from './records';

/**
 * 本人の PDS の space を、OAuth セッションで直接呼ぶ。`@atproto/api` の版は space のメソッドを
 * 持たないので fetchHandler で XRPC を組み立てる。atproto-proxy を付けない（PDS 自身が処理する）。
 *
 * 非公開のデータはここからしか書かない。公開 repo（com.atproto.repo.*）の書き込みを
 * このモジュールに足さないこと（PREF-07）。
 */

/** PDS の space の呼び出しの失敗。status があるので isAuthorizationError でも判定できる。 */
export class SpaceCallError extends Error {
	constructor(
		public readonly status: number,
		public readonly code: string | undefined,
		message: string,
		/** 429で、送り直してよくなるまでの時間。 */
		public readonly retryAfterMs?: number,
	) {
		super(message);
		this.name = 'SpaceCallError';
	}
}

/** applyWrites の1回あたりの上限（@atproto/pds 0.6.0）。 */
export const APPLY_WRITES_LIMIT = 200;

async function call<T>(
	session: OAuthSession,
	method: string,
	init: { query?: Record<string, string>; body?: unknown } = {},
): Promise<T> {
	const params = new URLSearchParams(init.query ?? {});
	const path = `/xrpc/${method}${params.size ? `?${params}` : ''}`;
	const response = await session.fetchHandler(path, {
		method: init.body !== undefined ? 'POST' : 'GET',
		...(init.body !== undefined
			? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body) }
			: {}),
	});
	const text = await response.text();
	const body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
	if (!response.ok) {
		throw new SpaceCallError(
			response.status,
			typeof body.error === 'string' ? body.error : undefined,
			typeof body.message === 'string' ? body.message : `${method} failed (${response.status})`,
			response.status === 429 ? parseRetryAfter(response.headers) : undefined,
		);
	}
	return body as T;
}

export type PdsSpaceSupport = 'supported' | 'unsupported' | 'unknown';

/**
 * PDS が Spaces に対応しているか。space の権限を持たないトークンでも見分けられるよう、
 * 応答の種類で判定する（design「PDSの対応は…で見分ける」）。
 */
export function classifySupport(error: unknown): PdsSpaceSupport {
	if (!(error instanceof SpaceCallError)) return 'unknown';
	// 対応している PDS は、権限が足りないことを 403 で返す。
	if (error.status === 403) return 'supported';
	if (
		error.status === 404 ||
		error.status === 501 ||
		error.code === 'MethodNotImplemented' ||
		error.code === 'XRPCNotSupported'
	)
		return 'unsupported';
	return 'unknown';
}

export async function probeSpaceSupport(session: OAuthSession): Promise<PdsSpaceSupport> {
	try {
		await call(session, 'com.atproto.space.listSpaces', {
			query: { spaceType: PRIVATE_SPACE_TYPE, limit: '1' },
		});
		return 'supported';
	} catch (error) {
		return classifySupport(error);
	}
}

/** 本人の space を作る。既にあれば何もしない。 */
export async function ensureSpace(session: OAuthSession): Promise<string> {
	try {
		await call(session, 'com.atproto.space.createSpace', {
			body: {
				spaceType: PRIVATE_SPACE_TYPE,
				skey: PRIVATE_SPACE_KEY,
				policy: { $type: 'com.atproto.personalspace.policy' },
			},
		});
	} catch (error) {
		if (!(error instanceof SpaceCallError && error.code === 'SpaceAlreadyExists')) throw error;
	}
	return privateSpaceUri(session.did);
}

export type SpaceRecordView = {
	collection: string;
	rkey: string;
	cid: string;
	value: Record<string, unknown>;
};

/** space の自分のレコードを全部読む。collection を省くと全コレクション。 */
export async function listAllRecords(
	session: OAuthSession,
	collection?: PrivateCollection,
): Promise<SpaceRecordView[]> {
	const space = privateSpaceUri(session.did);
	const records: SpaceRecordView[] = [];
	let cursor: string | undefined;
	do {
		const page = await call<{ cursor?: string; records: SpaceRecordView[] }>(
			session,
			'com.atproto.space.listRecords',
			{
				query: {
					space,
					repo: session.did,
					limit: '1000',
					...(collection ? { collection } : {}),
					...(cursor ? { cursor } : {}),
				},
			},
		);
		records.push(...page.records);
		cursor = page.records.length ? page.cursor : undefined;
	} while (cursor);
	return records;
}

export type SpaceWrite =
	| ({ op: 'create' } & PrivateRecordWrite)
	| ({ op: 'update' } & PrivateRecordWrite)
	| { op: 'delete'; collection: PrivateCollection | string; rkey: string };

/** 上限ごとに分けて書く。1回の applyWrites の中は全部成功するか全部失敗する。 */
export async function applyWrites(session: OAuthSession, writes: SpaceWrite[]): Promise<void> {
	const space = privateSpaceUri(session.did);
	for (let i = 0; i < writes.length; i += APPLY_WRITES_LIMIT) {
		await call(session, 'com.atproto.space.applyWrites', {
			body: {
				space,
				repo: session.did,
				writes: writes.slice(i, i + APPLY_WRITES_LIMIT).map((write) =>
					write.op === 'delete'
						? {
								$type: 'com.atproto.space.applyWrites#delete',
								collection: write.collection,
								rkey: write.rkey,
							}
						: {
								$type: `com.atproto.space.applyWrites#${write.op}`,
								collection: write.collection,
								rkey: write.rkey,
								value: write.value,
							},
				),
			},
		});
	}
}

/** 作成か更新かを問わず書く。 */
export async function putRecord(session: OAuthSession, write: PrivateRecordWrite): Promise<void> {
	await call(session, 'com.atproto.space.putRecord', {
		body: {
			space: privateSpaceUri(session.did),
			repo: session.did,
			collection: write.collection,
			rkey: write.rkey,
			record: write.value,
		},
	});
}

/** 消す。無いレコードを消しても成功する。 */
export async function deleteRecord(
	session: OAuthSession,
	collection: PrivateCollection,
	rkey: string,
): Promise<void> {
	await call(session, 'com.atproto.space.deleteRecord', {
		body: { space: privateSpaceUri(session.did), repo: session.did, collection, rkey },
	});
}

/** AppView に space を読ませるための token（1回限り・60秒）。 */
export async function getDelegationToken(session: OAuthSession): Promise<string> {
	const { token } = await call<{ token: string }>(session, 'com.atproto.space.getDelegationToken', {
		query: { space: privateSpaceUri(session.did) },
	});
	return token;
}

/**
 * 移行のために、space の中身を書き出しと一致させる書き込みを作る（design「移行はクライアントが…」）。
 * 書き出しにあるものは作成か更新、space にあって書き出しに無いものは削除。
 */
export function mirrorWrites(
	desired: PrivateRecordWrite[],
	existing: Array<Pick<SpaceRecordView, 'collection' | 'rkey'>>,
): SpaceWrite[] {
	const key = (r: { collection: string; rkey: string }) => `${r.collection}/${r.rkey}`;
	const have = new Set(existing.map(key));
	const want = new Set(desired.map(key));
	return [
		...desired.map(
			(write) => ({ op: have.has(key(write)) ? 'update' : 'create', ...write }) as SpaceWrite,
		),
		...existing
			// リアクションは移行で移すデータではなく、AppView の書き出しにも入らない（FEED-13）。
			// 消すと、戻して移し直したときに付けたリアクションが失われる。
			.filter((r) => !want.has(key(r)) && r.collection !== PRIVATE.reaction)
			.map((r) => ({ op: 'delete' as const, collection: r.collection, rkey: r.rkey })),
	];
}
