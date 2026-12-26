import { expect, test, type Page } from '@playwright/test';

for (const width of [320, 375, 1440]) {
	test(`game selection and finale at ${width}px`, async ({ page }, testInfo) => {
		await page.setViewportSize({ width, height: 900 });
		await page.addInitScript(() => {
			localStorage.setItem('nagi-locale', 'ja');
			let vibrations = 0;
			Object.defineProperty(navigator, 'vibrate', {
				value: () => {
					localStorage.setItem('zenkatsu-e2e-vibrations', String(++vibrations));
					return true;
				},
			});
		});
		let polls = 0;
		await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', (route) =>
			route.fulfill({
				json: {
					submissions: [
						{
							uri: 'at://did:plc:preview/tan.zenkatsu/2026-09-19',
							commentJa: ++polls > 1 ? '今日のきみも、すてきだよ！' : undefined,
							commentPending: polls <= 1,
						},
					],
				},
			}),
		);
		await page.goto('/dev/e2e/zenkatsu');
		await page.getByText('Open game', { exact: true }).click();
		const dialog = page.getByRole('dialog', { name: /今日のきみに/ });
		await expect(dialog).toBeVisible();
		await expect(dialog).toHaveCSS('background-color', 'rgb(9, 11, 16)');
		await expect(dialog.getByRole('heading', { level: 1 })).toContainText('そんなとき？');
		await expect(dialog.locator('.recommended-attribute')).toHaveText('おすすめ属性: 風');
		const rect = await dialog.boundingBox();
		expect(rect?.width).toBe(width);
		await expect(page.locator('.slot')).toHaveCount(3);
		await expect(page.locator('.hand-card').last()).toBeDisabled();
		await page.locator('.hand-card').nth(0).click();
		await expect(page.locator('.selected-card').first()).toContainText('きみが今日ここにいる');
		await page.locator('.hand-card').nth(1).click();
		await page.locator('.hand-card').nth(2).click();
		await page.locator('.hand-card').nth(3).click();
		await expect(page.locator('.selected-card')).toHaveCount(3);
		expect(
			await page.evaluate(() => Number(localStorage.getItem('zenkatsu-e2e-vibrations'))),
		).toBeGreaterThan(0);
		expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
		await dialog.evaluate((el) => (el.scrollTop = 0));
		await page.screenshot({ path: testInfo.outputPath('selection.png') });
		const helpButton = dialog.getByRole('button', { name: 'あそびかた', exact: true });
		await helpButton.click();
		const help = page.getByRole('dialog', { name: 'あそびかた', exact: true });
		await expect(help).toContainText('Nは2日、Rは3日、SRは4日、URは6日、AARは7日');
		await page.screenshot({ path: testInfo.outputPath('help.png') });
		await page.keyboard.press('Escape');
		await expect(help).not.toBeVisible();
		await expect(dialog).toBeVisible();
		await expect(helpButton).toBeFocused();
		await expect(page.locator('.selected-card')).toHaveCount(3);
		await page.getByRole('button', { name: 'これで出す' }).click();
		await expect(page.locator('.cutin')).toHaveCount(3);
		// カットインでは botたんが受け取り手として立つ。
		await expect(page.locator('.cutin-bot img')).toHaveCount(1);
		await expect(page.locator('.speech')).toContainText('今日のきみも、すてきだよ！', {
			timeout: 15000,
		});
		await expect(page.locator('.bot-review img')).toHaveAttribute('src', '/bot_assist_sitting.png');
		await page.screenshot({ path: testInfo.outputPath('review.png') });
		await page.locator('.finale').getByRole('button', { name: 'おわる' }).click();
		await expect(dialog).not.toBeVisible();
		await expect(page.getByTestId('submissions')).toHaveText('1');
	});
}

test('failed submission preserves selection and permits retry with reduced motion', async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', (route) =>
		route.fulfill({ json: { submissions: [] } }),
	);
	await page.goto('/dev/e2e/zenkatsu');
	await page.getByLabel('Fail submission').check();
	await page.getByText('Open game', { exact: true }).click();
	await page.locator('.hand-card').first().click();
	const noteField = page.getByLabel('このカードを選んだ理由・ストーリー（任意）');
	await noteField.fill('あ'.repeat(301));
	await expect(page.getByText('長すぎるみたい。少し短くしてね')).toBeVisible();
	await expect(page.getByRole('button', { name: 'これで出す' })).toBeDisabled();
	await noteField.fill('残しておきたい意図');
	await expect(page.getByText('9 / 300')).toBeVisible();
	await page.getByRole('button', { name: 'これで出す' }).click();
	await expect(page.getByRole('alert')).toBeVisible();
	await expect(page.locator('.selected-card')).toHaveCount(1);
	// 提出に失敗しても、書いた意図は消さない。
	await expect(noteField).toHaveValue('残しておきたい意図');
	await page.getByRole('button', { name: 'やめる', exact: true }).click();
	await page.getByLabel('Fail submission').uncheck();
	await page.getByText('Open game', { exact: true }).click();
	await page.locator('.hand-card').first().click();
	await page.getByRole('button', { name: 'これで出す' }).click();
	await expect(page.locator('.speech')).toContainText('botたんが考えているよ');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('board keeps the game open while reloading after a successful submission', async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', 'ja');
		localStorage.setItem('nagi-post-language', 'ja');
	});
	let submitted = false;
	let reloading = false;
	/*
	 * 総評は提出より遅れて載る。盤面が提出直後に引く1回では間に合わず、
	 * ゲーム側のポーリングが先に受け取る。閉じたあとに引き直せているかを、この時間差で見る。
	 */
	let submittedAt = 0;
	let publicReviewPolls = 0;
	const uri = 'at://did:plc:zenkatsu-preview/com.suibari.nagi.zenkatsu/2026-09-19';
	const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [] } }),
	);
	await page.route('**/xrpc/com.atproto.repo.getRecord**', (route) =>
		route.fulfill({
			json: {
				uri: 'at://did:plc:zenkatsu-preview/com.suibari.nagi.profile/self',
				cid,
				value: { $type: 'com.suibari.nagi.profile', displayName: 'Preview', description: '' },
			},
		}),
	);
	await page.route('**/xrpc/com.suibari.nagi.getCards**', (route) =>
		route.fulfill({
			json: {
				cards: [1, 2, 3].map((id) => ({
					volume: 1,
					id,
					rarity: 'R',
					attribute: 'wind',
					atk: 1200,
					def: 900,
					owned: true,
					nameJa: `きみの味方 ${id}`,
					nameEn: `Your ally ${id}`,
					raceJa: 'もふもふ族',
					raceEn: 'Fluffy',
					textJa: '今日のきみもすてきだよ。',
					textEn: 'You are wonderful today, too.',
				})),
				ownedCount: 3,
				totalCount: 3,
			},
		}),
	);
	const commentLanded = () => submittedAt > 0 && Date.now() - submittedAt > 3500;
	const note = '傘を忘れたきみを、味方が迎えに来るストーリー';
	let writtenNote: unknown;
	let writtenLangs: unknown;
	await page.route('**/xrpc/com.atproto.repo.putRecord', async (route) => {
		writtenNote = route.request().postDataJSON()?.record?.note;
		writtenLangs = route.request().postDataJSON()?.record?.langs;
		submitted = true;
		submittedAt = Date.now();
		await route.fulfill({ json: { uri, cid } });
	});
	await page.route('**/xrpc/com.suibari.nagi.ensureRecord', (route) => route.fulfill({ json: {} }));
	await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', async (route) => {
		const headers = route.request().headers();
		if (
			submitted &&
			new URL(route.request().url()).searchParams.has('date') &&
			!headers['atproto-proxy'] &&
			!headers['x-viewer-did']
		)
			publicReviewPolls++;
		if (submitted && !reloading) {
			reloading = true;
			// Leave the board loading long enough to cover the cut-in transition.
			await new Promise((resolve) => setTimeout(resolve, 2500));
		}
		await route.fulfill({
			json: {
				theme: {
					volume: 1,
					id: 1,
					themeDate: '2026-09-19',
					attribute: 'wind',
					tone: 'sunao',
					textJa: '今日のきみに、追い風を。',
					textEn: 'A tailwind for you today.',
				},
				viewer: {
					submitted,
					maxCards: 3,
					playable: [1, 2, 3].map((id) => ({ volume: 1, id, available: 1 })),
				},
				submissions: submitted
					? [
							{
								uri,
								cid: 'bafy-preview',
								cards: [],
								commentJa: commentLanded() ? 'きみの一歩を応援しているよ！' : undefined,
								commentPending: !commentLanded(),
								note,
								author: { did: 'did:plc:zenkatsu-preview', handle: 'preview.example' },
								createdAt: '2026-09-19T00:00:00Z',
								indexedAt: '2026-09-19T00:00:00Z',
							},
						]
					: [],
			},
		});
	});
	await page.goto('/dev/e2e/zenkatsu?board');
	const playButton = page.getByRole('button', { name: 'プレイする', exact: true });
	const guideButton = page.getByRole('button', { name: 'あそびかた', exact: true });
	await expect(page.locator('.theme-question')).toHaveText('そんなとき？');
	const playRect = await playButton.boundingBox();
	const guideRect = await guideButton.boundingBox();
	expect(playRect?.y).toBe(guideRect?.y);
	await guideButton.click();
	await expect(guideButton).toHaveAttribute('aria-expanded', 'true');
	const guide = page.getByRole('dialog', { name: 'あそびかた', exact: true });
	await expect(guide).toContainText('手持ちから1〜3枚');
	await expect(guide).toContainText('プレイは1日1回');
	await expect(guide).toContainText('Nは2日、Rは3日、SRは4日、URは6日、AARは7日');
	await expect(guide).toContainText('カードはなくならない');
	await guide.getByRole('button', { name: '閉じる', exact: true }).click();
	await expect(guide).not.toBeVisible();
	await playButton.click();
	await page.locator('.hand-card').first().click();
	await page.getByLabel('このカードを選んだ理由・ストーリー（任意）').fill(`  ${note}  `);
	await page.getByRole('button', { name: 'これで出す' }).click();
	await expect(page.locator('.speech')).toContainText('きみの一歩を応援しているよ！');
	// 作者の意図は前後の空白を落として、提出と同じレコードに入る。
	expect(writtenNote).toBe(note);
	// 翻訳の原文判定に使うので、投稿と同じく投稿言語の設定を書く。
	expect(writtenLangs).toEqual(['ja']);
	expect(publicReviewPolls).toBeGreaterThan(0);
	await page.locator('.finale').getByRole('button', { name: 'おわる' }).click();
	await expect(page.getByRole('dialog')).not.toBeVisible();
	await expect(
		page.getByText('今日のプレイは完了！ また明日のお題であそんでね', { exact: true }),
	).toBeVisible();
	// 閉じたあとの記録欄に総評が載っていること（提出直後の再取得だけだと「考えているよ…」で止まる）。
	await expect(page.locator('.record')).toContainText('きみの一歩を応援しているよ！');
	await expect(page.locator('.record')).not.toContainText('botたんが考えているよ');
	// 作者の意図は最初は畳んでおき、開いたときだけ本文を出す。
	const noteToggle = page.locator('.record').getByRole('button', { name: '作者の意図を見る' });
	await expect(noteToggle).toHaveAttribute('aria-expanded', 'false');
	await expect(page.locator('.record')).not.toContainText(note);
	await noteToggle.click();
	await expect(page.locator('.record')).toContainText(note);
	await page.locator('.record').getByRole('button', { name: '作者の意図をとじる' }).click();
	await expect(page.locator('.record')).not.toContainText(note);
});

test('author notes are translated only after they are opened', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', 'ja');
		localStorage.setItem('nagi-translation-language', 'en');
	});
	const uri = 'at://did:plc:zenkatsu-preview/com.suibari.nagi.zenkatsu/2026-09-19';
	const note = '傘を忘れたきみを、味方が迎えに来るストーリー';
	const translated = 'A story where an ally comes to pick you up\nwhen you forgot your umbrella';
	const requested: unknown[] = [];
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [] } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.translatePosts', async (route) => {
		const body = route.request().postDataJSON();
		requested.push(body);
		await route.fulfill({
			json: { translations: [{ uri, text: translated }], failures: [] },
		});
	});
	await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', (route) =>
		route.fulfill({
			json: {
				theme: {
					volume: 1,
					id: 1,
					themeDate: '2026-09-19',
					attribute: 'wind',
					tone: 'sunao',
					textJa: '今日のきみに、追い風を。',
					textEn: 'A tailwind for you today.',
				},
				submissions: [
					{
						uri,
						cid: 'bafy-preview',
						cards: [],
						commentJa: 'きみの一歩を応援しているよ！',
						commentPending: false,
						note,
						noteLangs: ['ja'],
						author: { did: 'did:plc:zenkatsu-preview', handle: 'preview.example' },
						createdAt: '2026-09-19T00:00:00Z',
						indexedAt: '2026-09-19T00:00:00Z',
					},
				],
			},
		}),
	);
	await page.goto('/dev/e2e/zenkatsu?board');
	const toggle = page.getByRole('button', { name: '作者の意図を見る' });
	await expect(toggle).toBeVisible();
	// 畳んだままの意図で生成枠を使わない。
	expect(requested).toEqual([]);
	await toggle.click();
	const body = page.getByRole('group', { name: '作者の意図' });
	await expect(body).toContainText('A story where an ally comes to pick you up');
	await expect(body).not.toContainText(note);
	expect(requested).toEqual([{ uris: [uri], targetLang: 'en' }]);
	// 意図はただのテキスト欄なので、訳文の改行もそのまま出す。
	expect(
		await body
			.locator('.plain')
			.first()
			.evaluate((el) => getComputedStyle(el).whiteSpace),
	).toBe('pre-line');
	await body.getByRole('button', { name: /原文/ }).click();
	await expect(body).toContainText(note);
});

test('standalone mock opens a completed three-card review without registration', async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	const writes: string[] = [];
	page.on('request', (request) => {
		if (request.url().includes('putRecord')) writes.push(request.url());
	});
	await page.goto('/dev/zenkatsu');
	await expect(page.locator('.review-cards .card')).toHaveCount(3);
	await expect(page.locator('.speech')).toContainText('自分を置き去りにしない3枚');
	await page.locator('.finale').getByRole('button', { name: 'おわる' }).click();
	await page.getByRole('button', { name: '選択・提出の演出を試す' }).click();
	for (let i = 0; i < 3; i++) await page.locator('.hand-card').nth(i).click();
	await page.getByRole('button', { name: 'これで出す' }).click();
	await expect(page.locator('.speech')).toContainText('自分を置き去りにしない3枚');
	expect(writes).toEqual([]);
});

test('the how-to-play dialog closes on a backdrop click', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/zenkatsu');
	await page.locator('.game-header').getByRole('button', { name: 'おわる' }).click();
	await page.getByRole('button', { name: '選択・提出の演出を試す' }).click();
	const help = page.getByRole('dialog', { name: 'あそびかた', exact: true });
	await page.locator('.game-actions').getByRole('button', { name: 'あそびかた' }).click();
	await expect(help).toBeVisible();
	// パネルの中を押しても閉じない。
	await help.locator('.flow').click();
	await expect(help).toBeVisible();
	// ::backdrop（パネルの外）は閉じる。アプリの他のモーダルと同じ挙動。
	await page.mouse.click(8, 450);
	await expect(help).not.toBeVisible();
	await expect(page.getByRole('dialog', { name: /がんばったのに/ })).toBeVisible();
});

test('card news review uses the feed bot avatar and profile link', async ({ page }) => {
	const bot = {
		did: 'did:plc:review-bot',
		handle: 'bot.example',
		displayName: 'botたん',
		avatar: 'https://example.com/bot-avatar.png',
	};
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({
			json: route.request().url().includes('getCardNews')
				? {
						items: [
							{
								uri: 'at://did:plc:demo/com.suibari.nagi.zenkatsu/demo',
								type: 'zenkatsu',
								author: { did: 'did:plc:demo', handle: 'demo.example' },
								cards: [],
								commentJa: 'すてきな3枚です！',
							},
						],
					}
				: { items: [], botActor: bot },
		}),
	);
	await page.goto('/cards');
	// 既定はゼンカツタブ。この検証はニュース側なので開き直す（このテストはロケールを固定しない）。
	await page.getByRole('tab', { name: /ニュース|News/ }).click();
	const avatar = page.locator('.card-bot-review .avatar-link');
	await expect(avatar).toHaveAttribute('href', `/profile/${bot.did}`);
	await expect(avatar.locator('img')).toHaveAttribute('src', bot.avatar);
	await expect(page.locator('.card-bot-review')).toContainText('すてきな3枚です！');
});

for (const reducedMotion of [false, true]) {
	test(`bonus reveal completes before an early review (reduced motion: ${reducedMotion})`, async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
		await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
		await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', (route) =>
			route.fulfill({
				json: {
					submissions: [
						{
							uri: 'at://did:plc:preview/tan.zenkatsu/2026-09-19',
							tailwindCount: 1,
							combos: [1, 2].map((id) => ({
								volume: 1,
								id,
								nameJa: `発見コンボ${id}`,
								nameEn: `Combo ${id}`,
								descJa: 'カードがつながった！',
								descEn: 'Connected!',
							})),
							commentJa: 'すぐ届いた総評です。',
						},
					],
				},
			}),
		);
		await page.goto('/dev/e2e/zenkatsu');
		await page.getByText('Open game', { exact: true }).click();
		await page.locator('.hand-card').first().click();
		await page.getByRole('button', { name: 'これで出す' }).click();
		if (!reducedMotion) {
			await expect(page.locator('.bonus-item.current h2')).toHaveText('おすすめ属性');
			await expect(page.locator('.bonus-item.revealed')).toHaveCount(1);
			await expect(page.locator('.speech')).not.toContainText('すぐ届いた総評です。');
			await expect(page.locator('.bonus-item.current h2')).toHaveText('発見コンボ1');
			await expect(page.locator('.speech')).not.toContainText('すぐ届いた総評です。');
			await expect(page.locator('.bonus-item.current h2')).toHaveText('発見コンボ2');
		}
		await expect(page.locator('.speech')).toContainText('すぐ届いた総評です。');
		// 演出が終わったら、成立した全項目が説明文つきで**同時に**残っていること。
		await expect(page.locator('.bonus-item.revealed h2')).toHaveText([
			'おすすめ属性',
			'発見コンボ1',
			'発見コンボ2',
		]);
		await expect(page.locator('.bonus-item.revealed .bonus-detail').last()).toBeVisible();
		await expect(page.locator('.bonus-progress')).toHaveText('3 / 3');
	});
}

test('skipping bonuses settles the sequence and closing cancels pending animation', async ({
	page,
}) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/zenkatsu');
	await page.locator('.game-header').getByRole('button', { name: 'おわる' }).click();
	await page.getByRole('button', { name: '選択・提出の演出を試す' }).click();
	await page.locator('.hand-card').first().click();
	await page.getByRole('button', { name: 'これで出す' }).click();
	await page.getByRole('button', { name: 'スキップ' }).click();
	await expect(page.locator('.bonus-item.revealed h2')).toHaveText([
		'おすすめ属性',
		'明日への一歩',
	]);
	await expect(page.locator('.speech')).toContainText('自分の頑張りを認めて');
	await expect(page.locator('.bonus-stage')).toHaveClass(/complete/);
	await page.waitForTimeout(1300);
	await expect(page.locator('.bonus-item.current h2')).toHaveText('明日への一歩');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('a late OAuth restore refreshes the board without blanking the theme', async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', 'ja');
		/*
		 * お題が出たあとに「…」へ戻った回数を数える。web-first assertion は条件が揃うまで
		 * 待つので、消えて戻る往復をまたいで通ってしまう。画面を細かく見張って捕まえる。
		 */
		const w = window as unknown as { zenkatsuBlanked: number };
		w.zenkatsuBlanked = 0;
		let themeSeen = false;
		setInterval(() => {
			if (document.querySelector('.theme-text')) themeSeen = true;
			else if (themeSeen && document.querySelector('.state')) w.zenkatsuBlanked++;
		}, 20);
	});
	let calls = 0;
	await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', async (route) => {
		const nth = ++calls;
		// 復元後の取り直しだけを遅くして、その最中の盤面を見えるようにする。本番でもこの
		// 2回目はログイン中の経路（PDS プロキシ）を通るので、1回目より確実に遅い。
		if (nth > 1) await new Promise((resolve) => setTimeout(resolve, 1500));
		await route.fulfill({
			json: {
				theme: {
					volume: 1,
					id: 1,
					themeDate: '2026-09-19',
					attribute: 'wind',
					tone: 'sunao',
					textJa: '今日のきみに、追い風を。',
					textEn: 'A tailwind for you today.',
				},
				...(nth > 1 ? { viewer: { submitted: false, maxCards: 3, playable: [] } } : {}),
				submissions: [],
			},
		});
	});
	await page.goto('/dev/e2e/zenkatsu?board&restore');
	await expect(page.locator('.theme-text')).toContainText('今日のきみに、追い風を。');
	// 復元に伴う取り直しは起きていて、viewer 付きの盤面に静かに入れ替わる。
	await expect(page.getByRole('button', { name: 'プレイする', exact: true })).toBeEnabled();
	expect(calls).toBeGreaterThan(1);
	// その間、一度出したお題は消えない。ここが「…」に戻ると、ログインしている人だけが
	// 復元を待つ数秒のあいだ、空の盤面を見ることになる。
	expect(
		await page.evaluate(() => (window as unknown as { zenkatsuBlanked: number }).zenkatsuBlanked),
	).toBe(0);
});

for (const first of ['public', 'authenticated'] as const) {
	test(`signed-in board displays the ${first} response without waiting for the other`, async ({
		page,
	}) => {
		await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
		await page.route('**/xrpc/**', (route) =>
			route.fulfill({ json: { items: [], cards: [], folders: [], uris: [], drafts: [] } }),
		);
		let release!: () => void;
		const pending = new Promise<void>((resolve) => (release = resolve));
		// ナビの未プレイ表示もサインイン時に認証付きで取りに来るので、回数ではなく種類で数える。
		const completed = new Set<'public' | 'authenticated'>();
		await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', async (route) => {
			const headers = route.request().headers();
			const authenticated = !!(headers['atproto-proxy'] || headers['x-viewer-did']);
			if (authenticated !== (first === 'authenticated')) await pending;
			await route.fulfill({
				json: {
					theme: {
						volume: 1,
						id: 1,
						themeDate: '2026-09-19',
						attribute: 'wind',
						tone: 'sunao',
						textJa: 'ページ遷移でも見えるお題',
						textEn: 'A theme after navigation',
					},
					submissions: [],
					...(authenticated ? { viewer: { submitted: false, maxCards: 3, playable: [] } } : {}),
				},
			});
			completed.add(authenticated ? 'authenticated' : 'public');
		});
		try {
			// 盤面がマウントされる前にログイン済みにする（ページ遷移時と同じ順序）。
			await page.goto('/dev/e2e/zenkatsu?board');
			await expect(page.locator('.theme-text')).toContainText('ページ遷移でも見えるお題');
			if (first === 'authenticated') {
				await expect(page.getByRole('button', { name: 'プレイする', exact: true })).toBeEnabled();
			}
			release();
			await expect.poll(() => completed.size).toBe(2);
			await expect(page.getByRole('button', { name: 'プレイする', exact: true })).toBeEnabled();
			await expect(page.locator('.theme-text')).toContainText('ページ遷移でも見えるお題');
		} finally {
			release();
		}
	});
}

for (const status of [403, 503]) {
	test(`board explains a ${status} viewer failure and keeps the public theme`, async ({ page }) => {
		await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
		await page.route('**/xrpc/**', (route) =>
			route.fulfill({ json: { items: [], cards: [], folders: [], uris: [], drafts: [] } }),
		);
		let fail = true;
		await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', (route) => {
			const headers = route.request().headers();
			const authenticated = !!(headers['atproto-proxy'] || headers['x-viewer-did']);
			if (authenticated && fail)
				return route.fulfill({ status, json: { error: 'Denied', message: 'Request failed' } });
			return route.fulfill({
				json: {
					theme: {
						volume: 1,
						id: 1,
						themeDate: '2026-09-19',
						attribute: 'wind',
						tone: 'sunao',
						textJa: '公開のお題',
						textEn: 'Public theme',
					},
					submissions: [],
					...(authenticated ? { viewer: { submitted: false, maxCards: 3, playable: [] } } : {}),
				},
			});
		});
		await page.goto('/dev/e2e/zenkatsu?board');
		await expect(page.locator('.theme-text')).toContainText('公開のお題');
		await expect(page.getByRole('button', { name: 'プレイする', exact: true })).toBeDisabled();
		if (status === 403) {
			await expect(
				page.getByRole('button', { name: '再ログインして権限を更新', exact: true }),
			).toBeVisible();
		} else {
			await expect(
				page.getByText('プレイ情報を取得できませんでした。もう一度お試しください。', {
					exact: true,
				}),
			).toBeVisible();
			await page.getByRole('button', { name: 'もう一度', exact: true }).click();
			await expect(
				page.getByText('プレイ情報を取得できませんでした。もう一度お試しください。', {
					exact: true,
				}),
			).toBeVisible();
			await expect(page.locator('.theme-text')).toContainText('公開のお題');
			fail = false;
			await page.getByRole('button', { name: 'もう一度', exact: true }).click();
			await expect(page.getByRole('button', { name: 'プレイする', exact: true })).toBeEnabled();
		}
	});
}

test('card news groups dates across pagination without displaying times', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({
			json: {
				items: [],
				submissions: [],
				theme: { themeDate: '2026-09-19', attribute: 'wind', textJa: 'お題', textEn: 'Theme' },
			},
		}),
	);
	await page.route('**/xrpc/com.suibari.nagi.getCardNews**', (route) => {
		const more = new URL(route.request().url()).searchParams.has('cursor');
		const dates = more
			? ['2026-09-18T01:23:00Z', '2026-09-17T01:23:00Z']
			: ['2026-09-18T14:23:00Z', '2026-09-18T05:23:00Z'];
		return route.fulfill({
			json: {
				items: dates.map((at) => ({
					uri: `at://did:plc:demo/com.suibari.nagi.zenkatsu/${at}`,
					type: 'zenkatsu',
					author: { did: 'did:plc:demo', handle: 'demo.example' },
					at,
					cards: [],
				})),
				...(!more ? { cursor: 'next' } : {}),
			},
		});
	});
	await page.goto('/cards');
	await page.getByRole('tab', { name: 'ニュース', exact: true }).click();
	await expect(page.locator('.day-heading time')).toHaveAttribute('datetime', '2026-09-18');
	await page.locator('button.more').click();
	await expect(page.locator('.news > .item')).toHaveCount(4);
	await expect(page.locator('.day-heading')).toHaveCount(2);
	await expect(page.locator('.day-heading time').last()).toHaveAttribute('datetime', '2026-09-17');
	await expect(page.locator('.news')).not.toContainText(/\d{1,2}:\d{2}/);
	await expect(page.locator('.item time')).toHaveCount(0);
});

test('a slow viewer request keeps play disabled until AppView confirms eligibility', async ({
	page,
}) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], cards: [], folders: [], uris: [], drafts: [] } }),
	);
	let release!: () => void;
	const stalled = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', async (route) => {
		const headers = route.request().headers();
		const authenticated = !!(headers['atproto-proxy'] || headers['x-viewer-did']);
		// ナビの未プレイ表示もサインイン時に認証付きで取りに来るので、盤面の分だけを
		// 止めようとせず、release までの認証付き取得をすべて止める。
		if (authenticated) await stalled;
		await route.fulfill({
			json: {
				theme: {
					volume: 1,
					id: 1,
					themeDate: '2026-09-19',
					attribute: 'wind',
					tone: 'sunao',
					textJa: '公開のお題',
					textEn: 'Public theme',
				},
				submissions: [],
				...(authenticated ? { viewer: { submitted: false, maxCards: 3, playable: [] } } : {}),
			},
		});
	});
	try {
		await page.goto('/dev/e2e/zenkatsu?board');
		await expect(page.locator('.theme-text')).toContainText('公開のお題');
		await expect(page.getByRole('button', { name: 'プレイする', exact: true })).toBeDisabled();
		await expect(page.getByText('プレイ情報を確認しています…', { exact: true })).toBeVisible();
		await expect(page.locator('.play-button .play-spinner')).toBeVisible();
		const buttonBox = (await page.locator('.play-button').boundingBox())!;
		expect((await page.locator('.play-status').boundingBox())!.y).toBeGreaterThanOrEqual(
			buttonBox.y + buttonBox.height,
		);
		await expect(
			page.getByText('プレイ情報の取得に時間がかかっています。もう一度試せます。', { exact: true }),
		).toBeVisible({ timeout: 10_000 });
		await expect(page.getByRole('button', { name: 'プレイする', exact: true })).toBeDisabled();
		release();
		await expect(page.getByRole('button', { name: 'プレイする', exact: true })).toBeEnabled();
		await expect(page.locator('.play-button .play-spinner')).toHaveCount(0);
		expect((await page.locator('.play-button').boundingBox())!.y).toBe(buttonBox.y);
	} finally {
		release();
	}
});

test('card hand is available from AppView while authenticated card status waits on PDS', async ({
	page,
}) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [] } }),
	);
	let release!: () => void;
	const stalled = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/xrpc/com.suibari.nagi.getCards**', async (route) => {
		const headers = route.request().headers();
		const authenticated = !!(headers['atproto-proxy'] || headers['x-viewer-did']);
		if (authenticated) await stalled;
		await route.fulfill({
			json: {
				cards: [
					{
						volume: 1,
						id: 1,
						rarity: 'R',
						attribute: 'wind',
						atk: 1200,
						def: 900,
						owned: true,
						nameJa: '公開の札',
						nameEn: 'Public card',
						raceJa: 'もふもふ族',
						raceEn: 'Fluffy',
						textJa: '今日もすてき',
						textEn: 'Wonderful today',
					},
				],
				ownedCount: 1,
				totalCount: 1,
			},
		});
	});
	await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', async (route) => {
		const headers = route.request().headers();
		const authenticated = !!(headers['atproto-proxy'] || headers['x-viewer-did']);
		await route.fulfill({
			json: {
				theme: {
					volume: 1,
					id: 1,
					themeDate: '2026-09-19',
					attribute: 'wind',
					tone: 'sunao',
					textJa: '公開のお題',
					textEn: 'Public theme',
				},
				submissions: [],
				...(authenticated
					? {
							viewer: {
								submitted: false,
								maxCards: 3,
								playable: [{ volume: 1, id: 1, available: 1 }],
							},
						}
					: {}),
			},
		});
	});
	try {
		await page.goto('/dev/e2e/zenkatsu?board&cards-through-network');
		await page.getByRole('button', { name: 'プレイする', exact: true }).click();
		await expect(page.locator('.hand-card')).toHaveCount(1);
		await expect(page.locator('.hand-card')).toContainText('公開の札');
	} finally {
		release();
	}
});

test('card news items carry reactions, open the card, and headline a world-first combo', async ({
	page,
}) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	const card = {
		volume: 1,
		id: 7,
		rarity: 'SR',
		attribute: 'wind',
		atk: 1800,
		def: 1200,
		owned: true,
		nameJa: '追い風の相棒',
		nameEn: 'Tailwind buddy',
		raceJa: 'もふもふ族',
		raceEn: 'Fluffy',
		textJa: '背中を押してくれる。',
		textEn: 'It gives you a push.',
	};
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], cards: [], folders: [], uris: [], drafts: [] } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.getCardNews**', (route) =>
		route.fulfill({
			json: {
				items: [
					{
						uri: 'at://did:plc:demo/com.suibari.nagi.zenkatsu/2026-09-19',
						cid: 'bafy-demo',
						type: 'comboFound',
						author: { did: 'did:plc:demo', handle: 'demo.example' },
						at: '2026-09-19T01:23:00Z',
						themeJa: 'お題',
						themeEn: 'Theme',
						cards: [card],
						tailwindCount: 1,
						combos: [1, 2].map((id) => ({
							volume: 1,
							id,
							nameJa: `発見コンボ${id}`,
							nameEn: `Combo ${id}`,
							descJa: 'カードがつながった！',
							descEn: 'Connected!',
						})),
						pioneerCombos: [
							{
								volume: 1,
								id: 1,
								nameJa: '発見コンボ1',
								nameEn: 'Combo 1',
								descJa: 'カードがつながった！',
								descEn: 'Connected!',
							},
						],
						reactions: [{ emoji: '🎉', reactors: [], hasMoreReactors: true }],
					},
				],
			},
		}),
	);
	await page.goto('/cards');
	await page.getByRole('tab', { name: 'ニュース', exact: true }).click();
	// 世界初の発見は、ゼンカツの回そのものだが見出しが変わる。
	await expect(page.locator('.headline.pioneer')).toHaveText(
		'コンボ「発見コンボ1」を世界で最初に見つけた！',
	);
	// 世界初の印は、成立した2つのうち pioneer のぶんだけに付く。
	await expect(page.locator('.zk-pioneer-note')).toHaveCount(1);
	await expect(page.locator('.zk-combo').first()).toContainText('世界で最初に見つけた！');
	// 既存のリアクションが並び、絵文字を足す導線がある。
	await expect(page.locator('.card-reactions .reaction-emoji')).toHaveText('🎉');
	await expect(
		page.locator('.card-reactions').getByRole('button', { name: 'リアクションする', exact: true }),
	).toBeVisible();
	// 札をタップすると拡大表示が開く。
	await page.locator('.card-slot').first().click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	await expect(dialog.locator('#draw-title')).toHaveText('追い風の相棒');
	await dialog.getByRole('button', { name: '閉じる', exact: true }).click();
	await expect(dialog).not.toBeVisible();
});

test('zenkatsu records carry a reaction row', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], cards: [], folders: [], uris: [], drafts: [] } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', (route) =>
		route.fulfill({
			json: {
				theme: {
					volume: 1,
					id: 1,
					themeDate: '2026-09-19',
					attribute: 'wind',
					tone: 'sunao',
					textJa: '公開のお題',
					textEn: 'Public theme',
				},
				submissions: [
					{
						uri: 'at://did:plc:demo/com.suibari.nagi.zenkatsu/2026-09-19',
						cid: 'bafy-demo',
						author: { did: 'did:plc:demo', handle: 'demo.example' },
						cards: [],
						commentJa: 'すてきな1枚だね！',
						commentPending: false,
						tailwindCount: 0,
						combos: [],
						reactions: [{ emoji: '🌸', reactors: [], hasMoreReactors: true }],
						createdAt: '2026-09-19T00:00:00Z',
						indexedAt: '2026-09-19T00:00:00Z',
					},
				],
			},
		}),
	);
	await page.goto('/cards');
	await expect(page.locator('.record .card-reactions .reaction-emoji')).toHaveText('🌸');
});

for (const emptyFirstPage of [false, true]) {
	test(`card news shows only UR and AAR draws across pages (empty first page: ${emptyFirstPage})`, async ({
		page,
	}) => {
		await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
		const draw = (rarity: string, id: number, day = '19') => ({
			uri: `at://did:plc:demo/com.suibari.nagi.cardGet/${id}`,
			cid: `bafy-${id}`,
			type: 'cardGet',
			author: { did: 'did:plc:demo', handle: 'demo.example' },
			at: `2026-09-${day}T01:23:00Z`,
			card: {
				volume: 1,
				id,
				rarity,
				attribute: 'wind',
				atk: 1800,
				def: 1200,
				owned: false,
				nameJa: `${rarity}の札${id}`,
				nameEn: `${rarity} card ${id}`,
				raceJa: 'もふもふ族',
				raceEn: 'Fluffy',
				textJa: 'すてきな札',
				textEn: 'A lovely card',
			},
		});
		const lowDraws = ['N', 'R', 'SR'].map((rarity, i) => draw(rarity, i + 1, '20'));
		const highlights = ['zenkatsu', 'comboFound'].map((type, i) => ({
			...draw('SR', i + 10),
			type,
			card: undefined,
			cards: [lowDraws[i].card],
			themeJa: `ハイライト${i}`,
			themeEn: `Highlight ${i}`,
		}));
		const cursors: (string | null)[] = [];
		await page.route('**/xrpc/**', (route) =>
			route.fulfill({ json: { items: [], cards: [], folders: [], uris: [], drafts: [] } }),
		);
		await page.route('**/xrpc/com.suibari.nagi.getCardNews**', (route) => {
			const cursor = new URL(route.request().url()).searchParams.get('cursor');
			cursors.push(cursor);
			return route.fulfill({
				json: cursor
					? { items: [draw('SR', 20, '18'), draw('UR', 21, '17'), draw('AAR', 22, '17')] }
					: {
							items: [
								...lowDraws,
								...(emptyFirstPage ? [] : [draw('UR', 4), ...highlights, draw('AAR', 5)]),
							],
							cursor: 'next-page',
						},
			});
		});
		await page.goto('/cards');
		await page.getByRole('tab', { name: 'ニュース', exact: true }).click();
		const items = page.locator('.news > .item');
		if (emptyFirstPage) {
			await expect(page.getByText('まだニュースはないよ')).toBeVisible();
			await expect(items).toHaveCount(0);
			await expect(page.locator('.day-heading')).toHaveCount(0);
		} else {
			await expect(items).toHaveCount(4);
			await expect(items.nth(0)).toContainText('URの札4');
			await expect(items.nth(1)).toContainText('ハイライト0');
			await expect(items.nth(2)).toContainText('ハイライト1');
			await expect(items.nth(3)).toContainText('AARの札5');
			await expect(page.locator('.day-heading time')).toHaveAttribute('datetime', '2026-09-19');
		}
		await page.locator('button.more').click();
		await expect(items).toHaveCount(emptyFirstPage ? 2 : 6);
		await expect(items.nth(emptyFirstPage ? 0 : 4)).toContainText('URの札21');
		await expect(items.last()).toContainText('AARの札22');
		await expect(page.locator('.day-heading time')).toHaveCount(emptyFirstPage ? 1 : 2);
		await expect(page.locator('.day-heading time').last()).toHaveAttribute(
			'datetime',
			'2026-09-17',
		);
		await expect(page.locator('.headline')).not.toContainText(['SRの札20']);
		await expect(page.locator('button.more')).toHaveCount(0);
		expect(cursors).toEqual([null, 'next-page']);
	});
}

test('trial cards follow own cards in the hand and can be played (CARD-11)', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';
	let written: unknown;
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [] } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.getCards**', (route) =>
		route.fulfill({
			json: {
				// 図鑑は持っていないカードの定義も返す。おためしカードはそれで描く。
				cards: [1, 2, 3, 4].map((id) => ({
					volume: 1,
					id,
					rarity: 'N',
					attribute: 'wind',
					atk: 1200,
					def: 900,
					owned: id === 1 || id === 4,
					nameJa: `きみの味方 ${id}`,
					nameEn: `Your ally ${id}`,
					raceJa: 'もふもふ族',
					raceEn: 'Fluffy',
					textJa: '今日のきみもすてきだよ。',
					textEn: 'You are wonderful today, too.',
				})),
				ownedCount: 2,
				totalCount: 4,
			},
		}),
	);
	await page.route('**/xrpc/com.atproto.repo.putRecord', async (route) => {
		written = route.request().postDataJSON()?.record?.cards;
		await route.fulfill({
			json: { uri: 'at://did:plc:zenkatsu-preview/com.suibari.nagi.zenkatsu/2026-09-19', cid },
		});
	});
	await page.route('**/xrpc/com.suibari.nagi.ensureRecord', (route) => route.fulfill({ json: {} }));
	await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', (route) =>
		route.fulfill({
			json: {
				theme: {
					volume: 1,
					id: 1,
					themeDate: '2026-09-19',
					attribute: 'wind',
					tone: 'sunao',
					textJa: '今日のきみに、追い風を。',
					textEn: 'A tailwind for you today.',
				},
				viewer: {
					submitted: false,
					maxCards: 3,
					playable: [
						{ volume: 1, id: 3, available: 0, restingDays: 1, trial: true },
						{ volume: 1, id: 4, available: 0, restingDays: 2 },
						{ volume: 1, id: 2, available: 1, trial: true },
						{ volume: 1, id: 1, available: 1 },
					],
				},
				submissions: [],
			},
		}),
	);
	await page.goto('/dev/e2e/zenkatsu?board&cards-through-network');
	await page.getByRole('button', { name: 'プレイする', exact: true }).click();
	const hand = page.locator('.hand-card');
	await expect(hand).toHaveCount(4);
	// 出せる札、自分のカード、おためしの順。
	await expect(hand.nth(0)).toContainText('きみの味方 1');
	await expect(hand.nth(1)).toContainText('きみの味方 2');
	await expect(hand.nth(2)).toContainText('きみの味方 4');
	await expect(hand.nth(3)).toContainText('きみの味方 3');
	await expect(hand.nth(0).locator('.trial-tag')).toHaveCount(0);
	await expect(hand.nth(1).locator('.trial-tag')).toHaveText('おためし');
	await expect(hand.nth(2).locator('.trial-tag')).toHaveCount(0);
	await expect(hand.nth(3).locator('.trial-tag')).toHaveText('おためし');
	await expect(hand.nth(3)).toBeDisabled();
	await expect(page.locator('.trial-note')).toContainText('はじめてカードを引いた日から9日間');
	const dialog = page.getByRole('dialog', { name: /今日のきみに/ });
	expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
	await hand.nth(1).click();
	await page.getByRole('button', { name: 'これで出す' }).click();
	await expect.poll(() => written).toEqual([{ volume: 1, id: 2 }]);
});

test('hand without trial cards shows no trial note', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', (route) =>
		route.fulfill({ json: { submissions: [] } }),
	);
	await page.goto('/dev/e2e/zenkatsu');
	await page.getByText('Open game', { exact: true }).click();
	await expect(page.locator('.hand-card').first()).toBeVisible();
	await expect(page.locator('.trial-note')).toHaveCount(0);
	await expect(page.locator('.trial-tag')).toHaveCount(0);
});

test.describe('hand filter (CARD-20)', () => {
	async function openHand(page: Page, hand: 'mixed' | 'packs', locale = 'ja') {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.addInitScript((value) => localStorage.setItem('nagi-locale', value), locale);
		await page.route('**/xrpc/com.suibari.nagi.getZenkatsu**', (route) =>
			route.fulfill({ json: { submissions: [] } }),
		);
		await page.goto(`/dev/e2e/zenkatsu?hand=${hand}`);
		await page.getByText('Open game', { exact: true }).click();
	}
	const chip = (page: Page, name: string) =>
		page.locator('.filters').getByRole('button', { name, exact: true });
	const cardNames = (page: Page) =>
		page
			.locator('.hand-card article')
			.evaluateAll((cards) => cards.map((c) => c.getAttribute('aria-label')));

	test('narrows by axis, keeps chosen cards in place, and submits them', async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 812 });
		await openHand(page, 'mixed');
		await expect(page.locator('.hand-card')).toHaveCount(31);
		await expect(page.locator('.filters [aria-pressed="true"]')).toHaveCount(0);
		// vol.1 と記念日だけの手札では、パックの条件を出さない。
		await expect(page.getByRole('group', { name: 'パックでしぼる' })).toHaveCount(0);
		await expect(page.locator('.filter').first()).toHaveText(/風\s*おすすめ/);
		// 出せるおすすめ属性が先頭、クールダウン中のおすすめ属性は後ろ。
		expect((await cardNames(page)).slice(0, 4)).toEqual(
			[11, 17, 23, 29].map((n) => `vol.1の味方 ${n}`),
		);

		await chip(page, '風 おすすめ').click();
		await chip(page, 'R').click();
		await expect(page.getByRole('status')).toHaveText('2枚みつかったよ');
		expect(await cardNames(page)).toEqual(['vol.1の味方 29', 'vol.1の味方 5']);
		await page.locator('.hand-card').first().click();

		await chip(page, '水').click();
		await expect(page.locator('.filters [aria-pressed="true"]')).toHaveText(['水', 'R']);
		await expect(page.getByRole('status')).toHaveText('2枚みつかったよ');
		const pinned = ['vol.1の味方 29', 'vol.1の味方 4', 'vol.1の味方 28'];
		expect(await cardNames(page)).toEqual(pinned);
		await expect(page.locator('.hand-card').first()).toHaveAttribute('aria-pressed', 'true');
		// 外しても、条件を変えるまでは並びを動かさない。
		await page.locator('.hand-card').first().click();
		await expect(page.locator('.selected-card')).toHaveCount(0);
		expect(await cardNames(page)).toEqual(pinned);
		await page.locator('.hand-card').first().click();
		await page.locator('.hand-card').nth(1).click();
		await expect(page.locator('.selected-card')).toHaveCount(2);

		await page.getByRole('button', { name: 'これで出す' }).click();
		await expect(page.locator('.review-cards article')).toHaveCount(2);
		await expect(page.getByTestId('submissions')).toHaveText('1');
	});

	test('drops an unchosen card only when the filter changes', async ({ page }) => {
		await openHand(page, 'mixed');
		await page.locator('.hand-card').first().click();
		await chip(page, '水').click();
		await page.locator('.hand-card').first().click();
		await expect(page.locator('.hand-card')).toHaveCount(6);
		await chip(page, '使えるものだけ').click();
		await expect(page.locator('.hand-card')).toHaveCount(4);
		await expect(page.locator('.hand-card:disabled')).toHaveCount(0);
	});

	test('explains an empty result and clears every axis', async ({ page }) => {
		await openHand(page, 'mixed');
		await chip(page, '水').click();
		await chip(page, 'N').click();
		await chip(page, '使えるものだけ').click();
		await expect(page.locator('.hand-card')).toHaveCount(0);
		await expect(page.getByRole('status')).toHaveText('ぴったりのカードがないみたい');
		await page.getByRole('button', { name: '絞り込みを解除' }).click();
		await expect(page.locator('.hand-card')).toHaveCount(31);
		await expect(page.locator('.filters [aria-pressed="true"]')).toHaveCount(0);
		await expect(page.locator('.filter').first()).toBeFocused();
	});

	test('offers packs and anniversary cards once two packs are in hand', async ({ page }) => {
		await openHand(page, 'packs');
		const packs = page.getByRole('group', { name: 'パックでしぼる' });
		await expect(packs.getByRole('button')).toHaveText(['vol.1', 'vol.2', '記念日']);
		await chip(page, 'vol.2').click();
		await expect(page.locator('.hand-card')).toHaveCount(50);
		await chip(page, '記念日').click();
		expect(await cardNames(page)).toEqual(['記念日の味方']);
		await chip(page, 'SR以上').click();
		await expect(page.locator('.hand-card')).toHaveCount(1);
	});

	test('a failed submission keeps the filter; reopening clears it', async ({ page }) => {
		await openHand(page, 'mixed');
		await page.getByRole('button', { name: 'やめる', exact: true }).click();
		await page.getByLabel('Fail submission').check();
		await page.getByText('Open game', { exact: true }).click();
		await chip(page, '水').click();
		await page.locator('.hand-card').first().click();
		await page.getByRole('button', { name: 'これで出す' }).click();
		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page.locator('.selected-card')).toHaveCount(1);
		await expect(chip(page, '水')).toHaveAttribute('aria-pressed', 'true');
		await expect(page.locator('.hand-card')).toHaveCount(5);
		await page.getByRole('button', { name: 'やめる', exact: true }).click();
		await page.getByText('Open game', { exact: true }).click();
		await expect(page.locator('.filters [aria-pressed="true"]')).toHaveCount(0);
		await expect(page.locator('.hand-card')).toHaveCount(31);
	});

	test('works from the keyboard', async ({ page }) => {
		await openHand(page, 'mixed');
		await page.getByLabel('このカードを選んだ理由・ストーリー（任意）').focus();
		await page.keyboard.press('Tab');
		await expect(page.locator('.filter').first()).toBeFocused();
		await page.keyboard.press('Space');
		await expect(page.locator('.filter').first()).toHaveAttribute('aria-pressed', 'true');
		await expect(page.locator('.filter').first()).toBeFocused();
		await expect(page.locator('.hand-card')).toHaveCount(5);
		await page.keyboard.press('Enter');
		await expect(page.locator('.filter').first()).toHaveAttribute('aria-pressed', 'false');
		await expect(page.locator('.hand-card')).toHaveCount(31);
	});

	for (const locale of ['ja', 'en']) {
		test(`fits 320px without hiding cards behind the footer (${locale})`, async ({ page }) => {
			await page.setViewportSize({ width: 320, height: 640 });
			await openHand(page, 'packs', locale);
			const dialog = page.locator('dialog.game');
			const noOverflow = () => dialog.evaluate((el) => el.scrollWidth <= el.clientWidth);
			expect(await noOverflow()).toBe(true);
			const first = page.locator('.filter').first();
			await first.evaluate((el) => el.scrollIntoView({ block: 'start' }));
			const before = await first.boundingBox();
			await first.click();
			await page.locator('.filter', { hasText: 'vol.2' }).click();
			expect(await noOverflow()).toBe(true);
			// 一覧が短くなっても、押した条件は同じ場所にある。
			expect(Math.abs((await first.boundingBox())!.y - before!.y)).toBeLessThan(2);
			await dialog.evaluate((el) => (el.scrollTop = el.scrollHeight));
			const last = await page.locator('.hand-card').last().boundingBox();
			const footer = await page.locator('.game-actions').boundingBox();
			expect(last!.y + last!.height).toBeLessThanOrEqual(footer!.y);
		});
	}
});
