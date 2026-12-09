import { expect, test, type Page } from '@playwright/test';

const me = 'did:plc:playwright-bridge';
const PDS = 'https://pds.bridge.example';

type Seed = { status: string; from?: string; to?: string };
type Options = {
	seed?: Seed | 'unimplemented';
	startResult?: Seed | 'forbidden';
	members?: string[];
	limit?: number;
	failAddAt?: string;
};

const actor = (did: string, name: string) => ({
	did,
	handle: `${name}.example`,
	displayName: name,
});

/** Bluesky のフォロー（新しい順）。Nagi を使っている人・使っていない人・自分・既存メンバー・ミュート中・botたんを混ぜる。 */
const follows = [
	'did:plc:alice',
	'did:plc:not-on-nagi',
	'did:plc:member',
	'did:plc:muted',
	me,
	'did:plc:bot',
	'did:plc:bob',
	'did:plc:carol',
];
const nagiActors: Record<string, Record<string, unknown>> = {
	'did:plc:alice': actor('did:plc:alice', 'Alice'),
	'did:plc:member': actor('did:plc:member', 'Member'),
	'did:plc:muted': actor('did:plc:muted', 'Muted'),
	'did:plc:bot': { ...actor('did:plc:bot', 'bot-tan'), isBot: true },
	'did:plc:bob': actor('did:plc:bob', 'Bob'),
	'did:plc:carol': actor('did:plc:carol', 'Carol'),
};

/** 2020年2月：10〜20日は Bluesky 由来（1日2件）、20日以降は Nagi の点。20日は両方ある日。 */
const blueskyValences = [2, -1, 3, 1, -2, 2, 4, 0.5, -3, 1, 2];
const seededMoods = [
	...blueskyValences.flatMap((valence, i) => {
		const day = 10 + i;
		return [0, 1].map((j) => ({
			uri: `at://${me}/app.bsky.feed.post/3kseed${day}${j ? 'b' : ''}`,
			date: `2020-02-${day}`,
			createdAt: `2020-02-${day}T0${j ? 9 : 1}:00:00.000Z`,
			valence: Math.max(-5, Math.min(5, Math.round(valence + (j ? 1 : -1)))) || 1,
			text: '',
			source: 'bluesky',
		}));
	}),
	...[20, 22, 23, 25, 26, 27, 29].map((day, i) => ({
		uri: `at://${me}/com.suibari.nagi.post/nagi${day}`,
		date: `2020-02-${day}`,
		createdAt: `2020-02-${day}T10:00:00.000Z`,
		valence: [4, 3, 2, 3, -1, 1, 2][i],
		text: `Nagi post on the ${day}th`,
	})),
];

async function mock(page: Page, options: Options = {}) {
	const calls: { method: string; body?: unknown; query?: string }[] = [];
	let seed: Seed | 'unimplemented' = options.seed ?? { status: 'none' };
	const members = [...(options.members ?? ['did:plc:member'])];
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'en'));
	await page.route('https://plc.directory/**', (route) =>
		route.fulfill({
			json: {
				id: me,
				service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }],
			},
		}),
	);
	await page.route(`${PDS}/xrpc/com.atproto.repo.listRecords?**`, (route) => {
		const url = new URL(route.request().url());
		calls.push({ method: 'listRecords', query: url.searchParams.get('collection') ?? '' });
		route.fulfill({
			json: {
				records: follows.map((subject, i) => ({
					uri: `at://${me}/app.bsky.graph.follow/${i}`,
					cid: 'bafy',
					value: { $type: 'app.bsky.graph.follow', subject, createdAt: '2026-12-01T00:00:00Z' },
				})),
			},
		});
	});
	await page.route('**/xrpc/**', async (route) => {
		const url = new URL(route.request().url());
		if (url.origin === PDS) return route.fallback();
		const method = url.pathname.split('/').pop() ?? '';
		const body = route.request().postDataJSON?.() ?? undefined;
		calls.push({ method, body, query: url.search });
		const unimplemented = () =>
			route.fulfill({
				status: 501,
				json: { error: 'MethodNotImplemented', message: 'Method Not Implemented' },
			});
		switch (method) {
			case 'com.suibari.nagi.getBlueskySeed':
				return seed === 'unimplemented' ? unimplemented() : route.fulfill({ json: seed });
			case 'com.suibari.nagi.startBlueskySeed': {
				if (seed === 'unimplemented') return unimplemented();
				if (options.startResult === 'forbidden')
					return route.fulfill({
						status: 403,
						json: { error: 'ScopeMissingError', message: 'Missing required scope' },
					});
				seed = options.startResult ?? { status: 'pending' };
				return route.fulfill({ json: seed });
			}
			case 'com.suibari.nagi.deleteBlueskySeed':
				seed = { status: 'none' };
				return route.fulfill({ json: seed });
			case 'com.suibari.nagi.getActors': {
				const dids = url.searchParams.getAll('actors');
				return route.fulfill({
					json: { actors: dids.flatMap((did) => (nagiActors[did] ? [nagiActors[did]] : [])) },
				});
			}
			case 'com.suibari.nagi.getPrivateList':
				return route.fulfill({
					json: {
						members: members.map((did) => nagiActors[did] ?? actor(did, did.slice(8))),
						limit: options.limit ?? 200,
					},
				});
			case 'com.suibari.nagi.setPrivateListMember': {
				const { memberDid, included } = body as { memberDid: string; included: boolean };
				if (memberDid === options.failAddAt)
					return route.fulfill({ status: 500, json: { error: 'InternalServerError' } });
				if (included && !members.includes(memberDid)) members.push(memberDid);
				return route.fulfill({ json: { memberDid, included } });
			}
			case 'com.suibari.nagi.getMutes':
				return route.fulfill({ json: { actors: [nagiActors['did:plc:muted']], tags: [] } });
			case 'com.suibari.nagi.getDiaries': {
				const from = url.searchParams.get('from') ?? '';
				const to = url.searchParams.get('to') ?? '';
				const inRange = from <= '2020-02-10' && '2020-02-29' <= to;
				return route.fulfill({
					json: {
						items: [],
						hasMore: false,
						moods: url.searchParams.get('moods') === 'true' && inRange ? seededMoods : [],
						moodPending: 0,
					},
				});
			}
			case 'com.atproto.repo.getRecord':
				return route.fulfill({ status: 400, json: { error: 'RecordNotFound' } });
		}
		return route.fulfill({
			json: { items: [], folders: [], uris: [], drafts: [], hasMore: false, actors: [], tags: [] },
		});
	});
	return { calls, members };
}

async function open(page: Page) {
	await page.goto('/dev/e2e/bluesky-bridge');
	await expect(page.getByRole('button', { name: 'Start as a new user' })).toBeVisible();
}

test('new users are offered the bridge before the tutorial, with nothing preselected', async ({
	page,
}) => {
	const { calls } = await mock(page);
	await open(page);
	await page.getByRole('button', { name: 'Start as a new user' }).click();

	const dialog = page.getByRole('dialog', { name: 'Bring things over from Bluesky' });
	await expect(dialog).toBeVisible();
	await expect(page.getByRole('dialog', { name: 'Getting started with Nagi' })).toHaveCount(0);
	const moodOption = dialog.getByRole('checkbox', { name: /Fill your mood graph/ });
	const followsOption = dialog.getByRole('checkbox', { name: /Add your Bluesky follows/ });
	await expect(moodOption).not.toBeChecked();
	await expect(followsOption).not.toBeChecked();
	await expect(dialog.getByRole('button', { name: 'Start' })).toBeDisabled();
	await expect(dialog).toContainText('never sent outside');
	expect(calls.some((call) => call.method === 'com.suibari.nagi.startBlueskySeed')).toBe(false);

	await moodOption.check();
	await dialog.getByRole('button', { name: 'Start' }).click();
	await expect(dialog).toContainText('started reading your feelings');
	expect(calls.filter((call) => call.method === 'com.suibari.nagi.startBlueskySeed')).toHaveLength(
		1,
	);
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(page.getByRole('dialog', { name: 'Getting started with Nagi' })).toBeVisible();

	// 答えた案内は、読み込み直しても出さない。
	await page.reload();
	await expect(page.getByRole('button', { name: 'Start as a new user' })).toBeVisible();
	await expect(dialog).toHaveCount(0);
});

test('skipping the bridge starts nothing and goes straight to the tutorial', async ({ page }) => {
	const { calls } = await mock(page);
	await open(page);
	await page.getByRole('button', { name: 'Start as a new user' }).click();
	await page.getByRole('button', { name: 'Not now' }).click();
	await expect(page.getByRole('dialog', { name: 'Getting started with Nagi' })).toBeVisible();
	expect(calls.some((call) => call.method.includes('BlueskySeed') && call.body)).toBe(false);
	expect(calls.some((call) => call.method === 'listRecords')).toBe(false);
});

test('choosing follows imports Nagi users from the Bluesky follows into Home', async ({ page }) => {
	const { calls, members } = await mock(page);
	await open(page);
	await page.getByRole('button', { name: 'Start as a new user' }).click();
	const dialog = page.getByRole('dialog', { name: 'Bring things over from Bluesky' });
	await dialog.getByRole('checkbox', { name: /Add your Bluesky follows/ }).check();
	await dialog.getByRole('button', { name: 'Start' }).click();

	await expect(page).toHaveURL(/\/settings\/bluesky-bridge\?follows=1$/);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	const candidates = page.locator('.candidates li');
	await expect(candidates).toHaveCount(3);
	// Nagi を使っていない人・自分・既存メンバー・ミュート中・botたんは出さず、フォローの順に並べる。
	await expect(candidates).toHaveText([/Alice/, /Bob/, /Carol/]);
	for (const name of ['Alice', 'Bob', 'Carol'])
		await expect(page.getByRole('checkbox', { name: `Add ${name} to Home` })).toBeChecked();
	expect(calls.find((call) => call.method === 'listRecords')?.query).toBe('app.bsky.graph.follow');

	await page.getByRole('checkbox', { name: 'Add Bob to Home' }).uncheck();
	await page.getByRole('button', { name: 'Add to Home' }).click();
	await expect(page.getByRole('status')).toContainText('Added 2 people to Home.');
	const added = calls
		.filter((call) => call.method === 'com.suibari.nagi.setPrivateListMember')
		.map((call) => call.body);
	expect(added).toEqual([
		{ memberDid: 'did:plc:alice', included: true },
		{ memberDid: 'did:plc:carol', included: true },
	]);
	expect(members).toEqual(['did:plc:member', 'did:plc:alice', 'did:plc:carol']);
	await expect(candidates).toHaveText([/Bob/]);
});

test('follow import respects the remaining Home slots and stops on failure', async ({ page }) => {
	const filler = Array.from({ length: 198 }, (_, i) => `did:plc:filler${i}`);
	const { calls } = await mock(page, {
		members: ['did:plc:member', ...filler],
		failAddAt: 'did:plc:alice',
	});
	await open(page);
	await page.getByRole('link', { name: 'Open bridge settings' }).click();
	await page.getByRole('button', { name: 'Load my Bluesky follows' }).click();

	await expect(page.getByText('1 selected (you can add up to 1)')).toBeVisible();
	await expect(page.getByRole('checkbox', { name: 'Add Alice to Home' })).toBeChecked();
	await expect(page.getByRole('checkbox', { name: 'Add Bob to Home' })).toBeDisabled();

	await page.getByRole('button', { name: 'Add to Home' }).click();
	await expect(page.getByRole('alert')).toContainText('Could not update your Home list');
	await expect(page.getByRole('checkbox', { name: 'Add Alice to Home' })).toBeChecked();
	expect(
		calls.filter((call) => call.method === 'com.suibari.nagi.setPrivateListMember'),
	).toHaveLength(1);
});

test('settings show the mood bridge state and undo it after confirming', async ({ page }) => {
	const { calls } = await mock(page, {
		seed: { status: 'ready', from: '2020-02-10', to: '2020-02-20' },
	});
	await open(page);
	await page.getByRole('link', { name: 'Open bridge settings' }).click();

	await expect(
		page.getByText('Created from your Bluesky posts, February 10, 2020 – February 20, 2020.'),
	).toBeVisible();
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByText('Undoing deletes the feelings')).toBeVisible();
	expect(calls.some((call) => call.method === 'com.suibari.nagi.deleteBlueskySeed')).toBe(false);
	await page.getByRole('group', { name: 'Undo' }).getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByText('Not created yet.')).toBeVisible();
	expect(calls.filter((call) => call.method === 'com.suibari.nagi.deleteBlueskySeed')).toHaveLength(
		1,
	);
	await page.getByRole('button', { name: 'Start' }).click();
	await expect(page.getByText('Reading the feelings in your Bluesky posts.')).toBeVisible();
});

test('an AppView without the bridge API shows it as coming soon', async ({ page }) => {
	await mock(page, { seed: 'unimplemented' });
	await open(page);
	await page.getByRole('button', { name: 'Start as a new user' }).click();
	const dialog = page.getByRole('dialog', { name: 'Bring things over from Bluesky' });
	await expect(dialog.getByRole('checkbox', { name: /Fill your mood graph/ })).toBeDisabled();
	await expect(dialog).toContainText('Coming soon');
	await expect(dialog.getByRole('checkbox', { name: /Add your Bluesky follows/ })).toBeEnabled();
	await dialog.getByRole('button', { name: 'Not now' }).click();
	await page
		.getByRole('dialog', { name: 'Getting started with Nagi' })
		.getByRole('button', { name: 'Close' })
		.click();

	await page.getByRole('link', { name: 'Open bridge settings' }).click();
	await expect(page.locator('[data-seed-status="unavailable"]')).toContainText('Coming soon');
	await expect(page.getByRole('button', { name: 'Start' })).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Load my Bluesky follows' })).toBeEnabled();
});

test('the mood graph mixes Bluesky moods in but marks them apart', async ({ page }) => {
	await mock(page);
	await open(page);
	await page.getByRole('link', { name: 'Open seeded diary' }).click();

	await expect(page.locator('.mood-legend')).toContainText('From Bluesky posts');
	await expect(page.locator('.mood-seed-note')).toContainText(
		'February 10, 2020 – February 20, 2020: moods read from your Bluesky posts',
	);
	await expect(page.locator('.mood-calendar [data-date="2020-02-14"]')).toHaveClass(
		/cell--bluesky/,
	);
	// Nagi の点がある日は Nagi の描き方。
	await expect(page.locator('.mood-calendar [data-date="2020-02-20"]')).not.toHaveClass(
		/cell--bluesky/,
	);
	await expect(page.locator('.mood-band--bluesky')).toHaveCount(10);

	// 14日を選ぶと、本文の代わりに由来と bsky.app へのリンクが出て、修正の操作は無い。
	await expect(page.locator('.mood-calendar [data-date="2020-02-14"]')).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	await expect(async () => {
		if (!(await page.locator('.detail-posts').getAttribute('open')))
			await page.locator('.detail-posts summary').click();
		await expect(page.locator('.detail-posts')).toHaveAttribute('open', '', { timeout: 1000 });
	}).toPass();
	const row = page.locator('.mood-day li.bluesky').first();
	await expect(page.locator('.mood-day li.bluesky')).toHaveCount(2);
	await expect(row.getByRole('link')).toHaveAttribute(
		'href',
		`https://bsky.app/profile/${me}/post/3kseed14`,
	);
	await expect(row.getByRole('link')).toHaveAttribute('target', '_blank');
	await expect(row).toContainText('From Bluesky');
	await expect(
		page.locator('.mood-day').getByRole('button', { name: /Tap to change/ }),
	).toHaveCount(0);

	// 20日は Nagi の点だけが修正できる。
	await page.locator('.mood-calendar [data-date="2020-02-20"]').click();
	await expect(page.locator('.mood-day li.bluesky')).toHaveCount(2);
	await expect(
		page.locator('.mood-day').getByRole('button', { name: /Tap to change/ }),
	).toHaveCount(1);
});
