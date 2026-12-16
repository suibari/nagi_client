import { GET_PROFILES_LIMIT, getProfiles } from '$lib/api/appview';
import { resumeAfterRateLimit } from '$lib/api/rate-limit';
import type { ActorView } from '$lib/api/types';
import { listRecords } from '$lib/atproto/pds';

export const FOLLOW_COLLECTION = 'app.bsky.graph.follow';
/** 読むフォローの上限（PROFILE-12）。100件×50ページ。 */
export const MAX_FOLLOW_RECORDS = 5_000;
const PAGE_SIZE = 100;

type ListRecords = typeof listRecords;
/** 429で待つあいだの表示と、アカウントが替わったときの中止（PROFILE-20）。 */
export type ResumeOptions = Pick<
	NonNullable<Parameters<typeof resumeAfterRateLimit>[1]>,
	'onWaiting' | 'active'
>;
type LookupProfiles = (dids: string[]) => Promise<{ actors: ActorView[] }>;

/** 本人PDSのフォローを新しい順に読み、フォロー先の DID を重複なしで返す。 */
export async function readFollowDids(
	did: string,
	{
		list = listRecords,
		max = MAX_FOLLOW_RECORDS,
		...resume
	}: { list?: ListRecords; max?: number } & ResumeOptions = {},
): Promise<string[]> {
	const dids: string[] = [];
	const seen = new Set<string>();
	let cursor: string | undefined;
	let read = 0;
	while (read < max) {
		const options = { limit: Math.min(PAGE_SIZE, max - read), cursor };
		const page = await resumeAfterRateLimit(() => list(did, FOLLOW_COLLECTION, options), resume);
		read += page.records.length;
		for (const record of page.records) {
			const subject = (record.value as { subject?: unknown } | undefined)?.subject;
			if (typeof subject !== 'string' || !subject.startsWith('did:') || seen.has(subject)) continue;
			seen.add(subject);
			dids.push(subject);
		}
		if (!page.cursor || page.records.length === 0 || page.cursor === cursor) break;
		cursor = page.cursor;
	}
	return dids;
}

/**
 * フォロー先のうち Nagi を使っている相手を、フォローの順のまま返す。
 * exclude（自分・既存メンバー・ミュート中）と botたんは照会の前後で除く。
 */
export async function findNagiCandidates(
	followDids: string[],
	exclude: (did: string) => boolean,
	lookup: LookupProfiles = (dids) => getProfiles(dids, { retryRateLimit: false }),
	resume: ResumeOptions = {},
): Promise<ActorView[]> {
	const targets = followDids.filter((did) => !exclude(did));
	const found = new Map<string, ActorView>();
	for (let index = 0; index < targets.length; index += GET_PROFILES_LIMIT) {
		const batch = targets.slice(index, index + GET_PROFILES_LIMIT);
		const { actors } = await resumeAfterRateLimit(() => lookup(batch), resume);
		for (const actor of Array.isArray(actors) ? actors : []) {
			if (actor?.did && !actor.isBot && !exclude(actor.did)) found.set(actor.did, actor);
		}
	}
	return targets.flatMap((did) => {
		const actor = found.get(did);
		return actor ? [actor] : [];
	});
}

/** 既定の選択：新しくフォローした順に、上限の残り枠まで。 */
export function initialSelection(candidates: ActorView[], remaining: number): string[] {
	return candidates.slice(0, Math.max(0, remaining)).map((actor) => actor.did);
}

/** 選択を切り替える。残り枠を超えて選ばせない。 */
export function toggleSelection(
	selected: readonly string[],
	did: string,
	remaining: number,
): string[] {
	if (selected.includes(did)) return selected.filter((value) => value !== did);
	if (selected.length >= remaining) return [...selected];
	return [...selected, did];
}

export type ImportResult = { added: string[]; failedAt?: string; error?: unknown };

/** 1人ずつ順に加える。429なら待って同じ人から続け、ほかの失敗ではそこで止めて成功した分を返す（PROFILE-12・20）。 */
export async function importMembers(
	actors: ActorView[],
	add: (actor: ActorView) => Promise<unknown>,
	onProgress?: (added: number) => void,
	resume: ResumeOptions = {},
): Promise<ImportResult> {
	const added: string[] = [];
	for (const actor of actors) {
		try {
			await resumeAfterRateLimit(() => add(actor), resume);
		} catch (error) {
			return { added, failedAt: actor.did, error };
		}
		added.push(actor.did);
		onProgress?.(added.length);
	}
	return { added };
}
