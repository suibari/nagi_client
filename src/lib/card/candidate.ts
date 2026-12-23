import { ApiRequestError, putPreferences } from '$lib/api/appview';
import type { PreferencesView } from '$lib/api/types';
import { adoptFeatureSwitches } from '$lib/preferences/feature-switches';
import { forgetCard } from './cache.svelte';

/**
 * 名刺の候補を選ぶ・名刺を非表示にする（PROFILE-25・NOTIFY-18）。正本は AppView。
 * - accepted: 候補が名刺になった
 * - stopped: 名刺を非表示にした（今の名刺も出さない）
 * - replaced: 見ていた候補が新しい候補に置き換わっていた・もう止めていた。何も変わっていない
 */
export type CandidateDecision = 'accepted' | 'stopped' | 'replaced';

function settle(did: string, view: PreferencesView) {
	adoptFeatureSwitches(view);
	// ホバーの名刺は did ごとに覚えているので、次に開くときに読み直させる。
	forgetCard(did);
	return view;
}

export async function acceptCandidate(
	did: string,
	candidateId: string,
): Promise<{ decision: CandidateDecision; view?: PreferencesView }> {
	try {
		const view = await putPreferences({ acceptBusinessCardCandidate: candidateId });
		return { decision: 'accepted', view: settle(did, view) };
	} catch (error) {
		if (isCandidateReplaced(error)) return { decision: 'replaced' };
		throw error;
	}
}

export async function stopBusinessCard(
	did: string,
): Promise<{ decision: CandidateDecision; view: PreferencesView }> {
	const view = await putPreferences({ featureSwitches: { businessCard: false } });
	return { decision: 'stopped', view: settle(did, view) };
}

export async function resumeBusinessCard(did: string): Promise<PreferencesView> {
	return settle(did, await putPreferences({ featureSwitches: { businessCard: true } }));
}

export const isCandidateReplaced = (error: unknown) =>
	error instanceof ApiRequestError &&
	error.status === 409 &&
	error.code === 'card_candidate_replaced';
