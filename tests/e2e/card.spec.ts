import { expect, test, type Page } from '@playwright/test';

// PROFILE-25・NOTIFY-18・API-46: 名刺の候補を選ぶ・非表示にする、名刺の ON/OFF。
const ME = 'did:plc:playwright-card';
const bot = { did: 'did:plc:bot', handle: 'bot.nagi.example', displayName: 'botたん', isBot: true };
const required = { readPositions: [], emojiFavorites: [], feedTabs: [] };
const ALL_ON = {
	activityAnalysis: true,
	drawingGift: true,
	postAssist: true,
	autoReaction: true,
	radio: true,
	spacesBadge: true,
	videoSelection: true,
	businessCard: true,
};
const CANDIDATE = {
	id: '00000000-0000-4000-8000-000000000001',
	createdAt: '2026-12-23T00:00:00.000Z',
	ja: {
		comment: '朝の散歩とコーヒーを大切にしている人だよ。小さな発見をていねいに言葉にしているね。',
		tagline: '朝の散歩で見つけた小さな発見を、ていねいに言葉にする人',
		tags: ['散歩', 'コーヒー', '写真'],
	},
	en: {
		comment:
			'Someone who treasures morning walks and coffee, and puts small discoveries into words.',
		tagline: 'Puts the small discoveries of morning walks into careful words',
		tags: ['walks', 'coffee', 'photos'],
	},
};

type State = {
	featureSwitches: Record<string, boolean>;
	businessCardCandidate?: typeof CANDIDATE;
	/** プロフィールに出ている名刺。 */
	card?: { comment: string; tagline: string; tags: string[] };
};

async function open(page: Page, state: State, options: { replaced?: boolean } = {}) {
	const saved: unknown[] = [];
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	const preferences = () => ({
		...required,
		featureSwitches: state.featureSwitches,
		...(state.businessCardCandidate ? { businessCardCandidate: state.businessCardCandidate } : {}),
	});
	await page.route('**/xrpc/**', async (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop() ?? '';
		switch (method) {
			case 'com.suibari.nagi.getPreferences':
				return route.fulfill({ json: preferences() });
			case 'com.suibari.nagi.putPreferences': {
				const body = route.request().postDataJSON() as {
					acceptBusinessCardCandidate?: string;
					featureSwitches?: Record<string, boolean>;
				};
				saved.push(body);
				if (body.acceptBusinessCardCandidate) {
					if (options.replaced)
						return route.fulfill({
							status: 409,
							json: { error: 'card_candidate_replaced', message: 'replaced' },
						});
					const text = state.businessCardCandidate!.ja;
					state.card = { comment: text.comment, tagline: text.tagline, tags: text.tags };
					state.businessCardCandidate = undefined;
				}
				if (body.featureSwitches?.businessCard === false) {
					state.card = undefined;
					state.businessCardCandidate = undefined;
				}
				state.featureSwitches = { ...state.featureSwitches, ...body.featureSwitches };
				return route.fulfill({ json: preferences() });
			}
			case 'com.suibari.nagi.getProfile':
				return route.fulfill({
					json: {
						profile: {
							did: ME,
							handle: 'me.nagi.example',
							displayName: 'すいばり',
							postCount: 120,
							joinedAt: '2026-10-01T00:00:00.000Z',
							...(state.card
								? {
										...state.card,
										cardUpdatedAt: '2026-12-23T00:00:00.000Z',
									}
								: {}),
						},
						feed: { items: [], hasMore: false },
					},
				});
			case 'com.suibari.nagi.getNotifications':
				return route.fulfill({
					json: {
						items: state.businessCardCandidate
							? [
									{
										id: 'candidate-1',
										type: 'cardCandidate',
										actor: bot,
										subjectUri: `at://${ME}`,
										reasonUri: `at://${ME}/card-candidate/${CANDIDATE.id}`,
										createdAt: new Date().toISOString(),
										businessCardCandidate: state.businessCardCandidate,
									},
								]
							: [],
						hasMore: false,
					},
				});
			case 'com.suibari.nagi.getUnreadCount':
				return route.fulfill({ json: { count: state.businessCardCandidate ? 1 : 0 } });
			default:
				return route.fulfill({
					json: { items: [], folders: [], uris: [], drafts: [], tracks: [], hasMore: false },
				});
		}
	});
	await page.goto('/dev/e2e/card');
	await expect(page.getByRole('link', { name: 'Open notifications' })).toBeVisible({
		timeout: 20_000,
	});
	return { saved, state };
}

test('choosing the candidate in notifications publishes it and removes the row', async ({
	page,
}) => {
	const { saved } = await open(page, {
		featureSwitches: ALL_ON,
		businessCardCandidate: CANDIDATE,
	});
	await page.getByRole('link', { name: 'Open notifications' }).click();
	await expect(page.getByText('botたんさんが名刺の候補を作りました')).toBeVisible();
	await expect(page.getByText(CANDIDATE.ja.tagline)).toBeVisible();
	await expect(
		page.getByText('「これにする」を押すまで、プロフィールには表示されません。'),
	).toBeVisible();

	await page.getByRole('button', { name: 'これにする' }).click();
	await expect.poll(() => saved).toEqual([{ acceptBusinessCardCandidate: CANDIDATE.id }]);
	await expect(page.getByRole('status').filter({ hasText: '名刺を更新しました。' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'これにする' })).toHaveCount(0);
});

test('hiding asks once, turns the card off, and points to the settings', async ({ page }) => {
	const { saved } = await open(page, {
		featureSwitches: ALL_ON,
		businessCardCandidate: CANDIDATE,
		card: { comment: '前のひとこと', tagline: '前の紹介', tags: ['前'] },
	});
	await page.getByRole('link', { name: 'Open notifications' }).click();
	await page.getByRole('button', { name: '名刺を非表示にする' }).click();
	// 今の名刺がある人には、それも表示されなくなることを先に示す。
	await expect(page.getByText(/今の名刺とひとことが表示されなくなります/)).toBeVisible();
	expect(saved).toEqual([]);
	await page.getByRole('button', { name: '非表示にする', exact: true }).click();
	await expect.poll(() => saved).toEqual([{ featureSwitches: { businessCard: false } }]);
	await expect(page.getByRole('link', { name: '名刺の設定を開く' })).toBeVisible();
});

test('a replaced candidate is not applied', async ({ page }) => {
	await open(
		page,
		{ featureSwitches: ALL_ON, businessCardCandidate: CANDIDATE },
		{ replaced: true },
	);
	await page.getByRole('link', { name: 'Open notifications' }).click();
	await page.getByRole('button', { name: 'これにする' }).click();
	await expect(page.getByText(/選んだ候補は反映していません/)).toBeVisible();
});

test('the settings page turns the card back on and shows the candidate there', async ({ page }) => {
	const { saved, state } = await open(page, {
		featureSwitches: { ...ALL_ON, businessCard: false },
	});
	await page.getByRole('link', { name: 'Open card settings' }).click();
	const toggle = page.getByRole('switch', { name: '名刺を使う' });
	await expect(toggle).toHaveAttribute('aria-checked', 'false');
	await expect(page.getByText(/前の名刺は戻りません/)).toBeVisible();

	await toggle.click();
	await expect.poll(() => saved).toEqual([{ featureSwitches: { businessCard: true } }]);
	await expect(page.getByText(/新しい候補を作っています/)).toBeVisible();
	await expect(page.getByText(/いまは選べる候補がありません/)).toBeVisible();

	// 候補ができたら、通知を切っている人もここから選べる。
	state.businessCardCandidate = CANDIDATE;
	await page.goto('/dev/e2e/card');
	await page.getByRole('link', { name: 'Open card settings' }).click();
	await expect(page.getByText(CANDIDATE.ja.tagline)).toBeVisible({ timeout: 20_000 });
	await page.getByRole('button', { name: 'これにする' }).click();
	await expect(page.getByRole('status').filter({ hasText: '名刺を更新しました。' })).toBeVisible();
});

test('the settings page is disabled while the AppView does not know the switch', async ({
	page,
}) => {
	const { businessCard: _, ...old } = ALL_ON;
	await open(page, { featureSwitches: old });
	await page.getByRole('link', { name: 'Open card settings' }).click();
	await expect(page.getByRole('switch', { name: '名刺を使う' })).toBeDisabled();
	await expect(page.getByText('この設定はまだ使えません。')).toBeVisible();
});

test('the settings list puts the name card last in the Bot-tan group', async ({ page }) => {
	await open(page, { featureSwitches: ALL_ON });
	await page.getByRole('link', { name: 'Open card settings' }).click();
	await expect(page.getByRole('heading', { name: 'Nagiの名刺' })).toBeVisible();
	await page.getByRole('link', { name: '設定に戻る' }).click();
	const group = page.locator('section[aria-labelledby="settings-bot-heading"]');
	await expect(group.getByRole('link', { name: /Nagiの名刺/ })).toBeVisible();
	const hrefs = await group
		.locator('a')
		.evaluateAll((links) =>
			links.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
		);
	expect(hrefs.slice(-2)).toEqual(['/settings/bot-automation', '/settings/card']);
});

test('the old settings URL moves to /settings/card', async ({ page }) => {
	await open(page, { featureSwitches: ALL_ON });
	await page.getByRole('link', { name: 'Open legacy card settings' }).click();
	await expect(page).toHaveURL(/\/settings\/card$/);
	await expect(page.getByRole('switch', { name: '名刺を使う' })).toBeVisible();
});
