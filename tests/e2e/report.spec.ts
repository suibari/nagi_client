import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
});

async function captureMutes(page: Page) {
	const bodies: unknown[] = [];
	await page.route('**/xrpc/com.suibari.nagi.setMute', async (route) => {
		bodies.push(route.request().postDataJSON());
		await route.fulfill({ json: { muted: true } });
	});
	return bodies;
}

async function captureReports(page: Page, status = 200) {
	const bodies: unknown[] = [];
	await page.route('**/xrpc/com.suibari.nagi.createReport', async (route) => {
		bodies.push(route.request().postDataJSON());
		await route.fulfill(
			status === 200
				? { json: {} }
				: { status, json: { error: 'rate_limited', message: 'Too many reports' } },
		);
	});
	return bodies;
}

async function openMenu(page: Page, testId: string, item: string) {
	const section = page.getByTestId(testId);
	await section.getByRole('button', { name: 'その他の投稿操作' }).click();
	await page.getByRole('menuitem', { name: item }).click();
	return page.getByRole('dialog');
}

for (const width of [375, 1280]) {
	test(`reports another person's post at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		const bodies = await captureReports(page);
		const mutes = await captureMutes(page);
		await page.goto('/dev/e2e/report');
		const dialog = await openMenu(page, 'other-post', '運営に伝える');
		await expect(dialog.getByRole('heading', { name: 'この投稿を運営に伝える' })).toBeVisible();
		await expect(dialog.getByRole('checkbox', { name: /^投稿ミュート/ })).toBeChecked();
		const send = dialog.getByRole('button', { name: '送る' });
		await expect(send).toBeDisabled();
		await dialog.getByLabel('攻撃的・いやがらせ').check();
		await dialog.getByLabel('くわしく（任意）').fill('  言い方がきつかった  ');
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		);
		expect(overflow).toBeLessThanOrEqual(0);
		await send.click();
		await expect(dialog.getByRole('heading', { name: '運営に届けました' })).toBeVisible();
		// MOD-06: 届いたあとに、対象を投稿のミュートとして保存する。
		await expect
			.poll(() => mutes)
			.toEqual([
				{
					subjectType: 'post',
					subject: 'at://did:plc:report-other/com.suibari.nagi.post/other',
					muted: true,
				},
			]);
		expect(bodies).toEqual([
			{
				subject: { uri: 'at://did:plc:report-other/com.suibari.nagi.post/other' },
				reason: 'harassment',
				comment: '言い方がきつかった',
			},
		]);
	});
}

test('closes a pending report when its session ends', async ({ page }) => {
	const pending = Promise.withResolvers<void>();
	const started = Promise.withResolvers<void>();
	await page.route('**/xrpc/com.suibari.nagi.createReport', async (route) => {
		started.resolve();
		await pending.promise;
		await route.fulfill({ json: {} });
	});
	const mutes = await captureMutes(page);
	await page.goto('/dev/e2e/report');
	const dialog = await openMenu(page, 'other-post', '運営に伝える');
	await dialog.getByLabel('攻撃的・いやがらせ').check();
	await dialog.getByRole('button', { name: '送る' }).click();

	try {
		await started.promise;
		await page.evaluate(async () => {
			const sessionPath = '/src/lib/oauth/session.svelte.ts';
			const { session } = await import(/* @vite-ignore */ sessionPath);
			session.set(null);
		});
		await expect(dialog).toHaveCount(0);
		const response = page.waitForResponse('**/xrpc/com.suibari.nagi.createReport');
		pending.resolve();
		await response;
		expect(mutes).toEqual([]);
	} finally {
		pending.resolve();
	}
});

test('bot replies default to feedback on the reply', async ({ page }) => {
	const bodies = await captureReports(page);
	await page.goto('/dev/e2e/report');
	const dialog = await openMenu(page, 'bot-post', 'botたんの返答について伝える');
	await expect(dialog.getByLabel('返答が気になった')).toBeChecked();
	// botたんへのFBは、最初は自分にも表示したままにする（MOD-06）。
	await expect(dialog.getByLabel(/投稿ミュート/)).not.toBeChecked();
	await dialog.getByRole('button', { name: '送る' }).click();
	await expect(dialog.getByRole('heading', { name: '運営に届けました' })).toBeVisible();
	expect(bodies[0]).toMatchObject({ reason: 'botResponse' });
});

const sender = (id: string, name: string, emojis: string[]) => ({
	actor: { did: `did:plc:report-reactor-${id}`, handle: `${id}.nagi.example`, displayName: name },
	reactions: emojis.map((emoji) => ({ emoji })),
});

async function serveSenders(page: Page, response: { status?: number; senders?: unknown[] }) {
	await page.route('**/xrpc/com.suibari.nagi.getReactionSenders**', (route) =>
		route.fulfill(
			response.status
				? { status: response.status, json: { error: 'internal', message: 'failed' } }
				: { json: { senders: response.senders ?? [] } },
		),
	);
}

async function openReactionReport(page: Page) {
	await page.getByTestId('own-post').getByRole('button', { name: 'その他の投稿操作' }).click();
	await expect(page.getByRole('menuitem', { name: '運営に伝える', exact: true })).toHaveCount(0);
	await page.getByRole('menuitem', { name: 'リアクションを運営に伝える' }).click();
	return page.getByRole('dialog');
}

test('reactions on your own post are reported per reactor from the full list', async ({ page }) => {
	const bodies = await captureReports(page);
	// 表示中のリアクションに出ていない人（6人目以降・ミュートした相手）も、一覧から選べる（MOD-04）。
	await serveSenders(page, {
		senders: [
			sender('a', 'あおい', ['💢', '👍']),
			...['b', 'c', 'd', 'e', 'f'].map((id) => sender(id, `送り手${id}`, ['👍'])),
			sender('muted', 'ミュート中の人', ['😡']),
		],
	});
	await page.goto('/dev/e2e/report');
	const dialog = await openReactionReport(page);
	await expect(dialog.getByText('💢 👍')).toBeVisible();
	await expect(dialog.getByRole('checkbox', { name: /^リアクションミュート/ })).toBeChecked();
	await expect(dialog.getByLabel(/ミュート中の人/)).toBeVisible();
	await dialog.getByLabel(/ミュート中の人/).check();
	await dialog.getByLabel('攻撃的・いやがらせ').check();
	await dialog.getByRole('button', { name: '送る' }).click();
	await expect(dialog.getByRole('heading', { name: '運営に届けました' })).toBeVisible();
	expect(bodies[0]).toEqual({
		subject: {
			uri: 'at://did:plc:report-viewer/com.suibari.nagi.post/own',
			reactor: 'did:plc:report-reactor-muted',
		},
		reason: 'harassment',
	});
});

test('a lone reactor is preselected', async ({ page }) => {
	await serveSenders(page, { senders: [sender('a', 'あおい', ['💢'])] });
	await page.goto('/dev/e2e/report');
	const dialog = await openReactionReport(page);
	await expect(dialog.getByLabel(/あおい/)).toBeChecked();
});

test('no reportable reactions shows a note without a send button', async ({ page }) => {
	await serveSenders(page, { senders: [] });
	await page.goto('/dev/e2e/report');
	const dialog = await openReactionReport(page);
	await expect(dialog.getByText('通報できるリアクションはありません')).toBeVisible();
	await expect(dialog.getByRole('button', { name: '送る' })).toHaveCount(0);
});

test('a failed sender list blocks sending', async ({ page }) => {
	await serveSenders(page, { status: 500 });
	await page.goto('/dev/e2e/report');
	const dialog = await openReactionReport(page);
	await expect(dialog.getByRole('alert')).toHaveText(/リアクションを読み込めませんでした/);
	await expect(dialog.getByRole('button', { name: '送る' })).toHaveCount(0);
});

test('rate limiting keeps the dialog open with a message', async ({ page }) => {
	await captureReports(page, 429);
	await page.goto('/dev/e2e/report');
	const dialog = await openMenu(page, 'other-post', '運営に伝える');
	await dialog.getByLabel('スパム・宣伝').check();
	await dialog.getByRole('button', { name: '送る' }).click();
	await expect(dialog.getByRole('alert')).toHaveText(/しばらくしてから/);
	await expect(dialog.getByRole('button', { name: '送る' })).toBeEnabled();
});

test('a delivered report whose mute fails says it could not be hidden', async ({ page }) => {
	await captureReports(page);
	await page.route('**/xrpc/com.suibari.nagi.setMute', (route) =>
		route.fulfill({ status: 500, json: { error: 'internal', message: 'failed' } }),
	);
	await page.goto('/dev/e2e/report');
	const dialog = await openMenu(page, 'other-post', '運営に伝える');
	await dialog.getByLabel('スパム・宣伝').check();
	await dialog.getByRole('button', { name: '送る' }).click();
	await expect(dialog.getByRole('heading', { name: '運営に届けました' })).toBeVisible();
	await expect(dialog.getByRole('alert')).toHaveText(/非表示にできませんでした/);
});
