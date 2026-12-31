import { expect, test, type Page, type Route } from '@playwright/test';

// SEASON-09: 結ぶ・控えの保存が終わるまで失敗と出さない。
const DID = 'did:plc:hatsunagi-tie';
const FAILED = '結んだ記録を保存できませんでした。';
const TYING = '結んでいます…';
const paper = {
	year: 2027,
	title: '合成大吉',
	items: [
		{ key: 'wish', labelJa: '願望', labelEn: 'Wishes' },
		{ key: 'love', labelJa: '恋愛', labelEn: 'Love' },
		{ key: 'study', labelJa: '学問', labelEn: 'Study' },
	],
};
type Options = {
	commentStatus?: 'writing' | 'ready';
	/** 開いたときに、もう結んである（控えは届いていない）。 */
	tied?: boolean;
	/** 控えを書いたあと、AppView が取り込むまでに紐を返す回数。 */
	ingestAfterReads?: number;
};

async function open(page: Page, options: Options = {}) {
	const { commentStatus = 'ready', ingestAfterReads = 0 } = options;
	const server = {
		slot: options.tied ? 4 : (undefined as number | undefined),
		written: false,
		reads: 0,
		readsAfterWrite: 0,
		slotTaken: false,
	};
	/** 止めてある putRecord。テストが成否を決めて返す。 */
	const puts: Route[] = [];
	const mine = () => ({
		paper: { ...paper, commentStatus },
		...(server.slot === undefined ? {} : { slot: server.slot }),
		recordSaved: server.written && server.readsAfterWrite > ingestAfterReads,
	});
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', 'ja');
		// 一瞬でも出た文を逃さないよう、画面に現れた文をすべて残す。
		const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
		new MutationObserver(() => {
			const text = document.querySelector('section.status')?.textContent;
			if (text && text !== seen.at(-1)) seen.push(text);
		}).observe(document, { subtree: true, childList: true, characterData: true });
	});
	await page.clock.setFixedTime(new Date('2027-01-02T10:00:00+09:00'));
	await page.route('**/xrpc/**', (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop() ?? '';
		if (method === 'com.suibari.nagi.getOmikujiBoard') {
			server.reads++;
			if (server.written) server.readsAfterWrite++;
			const view = mine();
			return route.fulfill({
				json: {
					year: 2027,
					rows: 3,
					knotsPerRow: 8,
					drawOpen: true,
					knots: view.recordSaved
						? [{ slot: server.slot, actor: { did: DID, handle: 'tie.test' } }]
						: [],
					reservedSlots: [],
					mine: view,
				},
			});
		}
		if (method === 'com.suibari.nagi.tieOmikuji') {
			if (server.slotTaken) return route.fulfill({ status: 409, json: { error: 'SlotTaken' } });
			server.slot = route.request().postDataJSON().slot;
			return route.fulfill({ json: mine() });
		}
		if (method === 'com.atproto.repo.putRecord') {
			puts.push(route);
			return;
		}
		return route.fulfill({ json: { items: [], hasMore: false, feed: [] } });
	});
	await page.goto(`/dev/e2e/season-preview?did=${DID}`);
	await page.getByRole('link', { name: 'Open hatsunagi', exact: true }).click();
	return {
		server,
		puts,
		succeed: async () => {
			server.written = true;
			await puts.at(-1)!.fulfill({
				json: {
					uri: `at://${DID}/com.suibari.nagi.omikuji/2027`,
					cid: 'bafyreib2rxk3rybk3aobmv5cjuql3bm2twh4jo5uxgf5kpqcsgz7soitae',
				},
			});
		},
		reject: () => puts.at(-1)!.fulfill({ status: 500, json: { error: 'InternalServerError' } }),
	};
}
const tie = async (page: Page) => {
	await page.locator('.rope-board .slot.empty').nth(4).click();
	await page.getByRole('button', { name: 'ここに結ぶ' }).click();
};
const status = (page: Page) => page.locator('section.status');
const seen = async (page: Page) =>
	(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).join('\n');

test('保存が終わるまで紙と処理中の表示を保ち、失敗を一度も出さずに結べる', async ({ page }) => {
	// 解説を待つ取り直し（4秒ごと）が、保存の途中に割り込む長さまで待つ。
	const { server, puts, succeed } = await open(page, { commentStatus: 'writing' });
	await tie(page);
	await expect.poll(() => puts.length).toBe(1);
	const reads = server.reads;
	await page.waitForTimeout(5_000);
	expect(server.reads).toBe(reads);
	await expect(page.getByRole('button', { name: TYING })).toBeDisabled();
	await expect(page.getByRole('article', { name: '合成大吉' })).toBeVisible();
	await succeed();
	await expect(status(page).getByText('おみくじを結びました。')).toBeVisible();
	await expect(page.getByRole('button', { name: 'あなたのおみくじ' })).toBeVisible();
	expect(await seen(page)).not.toContain(FAILED);
});

test('AppViewの取り込みが遅れても失敗を出さず、取り込まれたら紐に並ぶ', async ({ page }) => {
	const { puts, succeed } = await open(page, { ingestAfterReads: 1 });
	await tie(page);
	await expect.poll(() => puts.length).toBe(1);
	await succeed();
	await expect(status(page).getByText('おみくじを結びました。')).toBeVisible();
	await expect(page.getByRole('button', { name: 'あなたのおみくじ' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'あなたのおみくじ' })).toBeVisible({
		timeout: 10_000,
	});
	expect(await seen(page)).not.toContain(FAILED);
});

test('保存に失敗したら伝え、もう一度保存する間は処理中にする', async ({ page }) => {
	const { puts, succeed, reject } = await open(page);
	const retry = page.getByRole('button', { name: 'もう一度保存する' });
	await tie(page);
	await expect.poll(() => puts.length).toBe(1);
	await reject();
	await expect(retry).toBeEnabled();
	await expect(status(page).getByText(FAILED).first()).toBeVisible();

	for (const finish of [reject, succeed]) {
		const count = puts.length;
		await retry.click();
		await expect.poll(() => puts.length).toBe(count + 1);
		await expect(status(page).getByText(TYING)).toBeVisible();
		await expect(status(page).getByText(FAILED)).toHaveCount(0);
		await expect(retry).toBeDisabled();
		await finish();
		if (finish === reject) await expect(status(page).getByText(FAILED).first()).toBeVisible();
	}
	await expect(status(page).getByText('おみくじを結びました。')).toBeVisible();
	await expect(status(page).getByText(FAILED)).toHaveCount(0);
});

test('開き直して控えが届いていなければ、もう一度保存できる', async ({ page }) => {
	await open(page, { tied: true });
	await expect(status(page).getByText(FAILED)).toBeVisible();
	await expect(page.getByRole('button', { name: 'もう一度保存する' })).toBeEnabled();
});

test('先に結ばれていた場所なら、紙を残して選び直してもらう', async ({ page }) => {
	const { server, puts } = await open(page);
	await expect(page.getByRole('article', { name: '合成大吉' })).toBeVisible();
	server.slotTaken = true;
	await tie(page);
	await expect(page.getByRole('alert')).toContainText('ちょうどほかの人が結びました');
	await expect(page.getByRole('button', { name: 'ここに結ぶ' })).toBeDisabled();
	expect(puts).toHaveLength(0);
	expect(await seen(page)).not.toContain(FAILED);
});
