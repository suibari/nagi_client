import { drawCard } from '$lib/api/appview';
import type { DrawCardResult } from '$lib/api/types';
import { welcomeTutorial } from '$lib/onboarding/tutorial.svelte';
import { reachedCardMilestone } from './celebration';
import { cardCollections } from './collection.svelte';

/**
 * サインイン中の本人が、今日のカード（my Nagi 枠）を引く。/cards のバナーとチュートリアルの共通口。
 * drawCard は抽選済みの日には同じカードを返すので、「見る」入口にも共用できる。
 */
export async function drawTodayCard(
	did: string,
): Promise<{ result: DrawCardResult; milestone: number | undefined }> {
	const result = await drawCard({ source: 'my_nagi' });
	const current = cardCollections.view(did);
	const milestone = reachedCardMilestone(current?.ownedCount, current?.totalCount, result);
	cardCollections.applyDraw(did, result);
	welcomeTutorial.markDone('card');
	return { result, milestone };
}
