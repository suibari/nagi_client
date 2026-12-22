import { expect, test, type Locator, type Page } from '@playwright/test';

const MAKER = 'did:plc:emoji-maker';
const OTHER = 'did:plc:someone';
const emoji = (name: string, did = MAKER) => ({
	uri: `at://${did}/blue.moji.collection.item/${name}`,
	cid: `bafy-${name}`,
	did,
	name: `:${name}:`,
	url: `/api/emoji-asset/${did}/${name}/bafy-${name}`,
	mediaType: 'image/png',
});
const explained = (name: string, did = MAKER) => ({
	emoji: emoji(name, did),
	explanation: {
		short: { ja: `${name}の短い解説`, en: `"${name}" in short.` },
		long: { ja: `${name}の解説だよ`, en: `"${name}" explained in English.` },
	},
});

const RECENT = [explained('cat'), explained('dog'), { emoji: emoji('plain') }];
const POPULAR = Array.from({ length: 10 }, (_, i) => explained(`pop${i}`));

type Author = Record<string, string>;
const AUTHORS: Record<string, Author> = {
	full: { did: MAKER, handle: 'maker.example', displayName: 'つくる人', avatar: '/api/blob/x/y' },
	nameless: { did: MAKER, handle: 'maker.example' },
	inactive: { did: MAKER, accountStatus: 'takendown' },
	gone: { did: MAKER },
};

type MockOptions = {
	author?: keyof typeof AUTHORS;
	/** 似た絵文字を返さない。 */
	noSimilar?: boolean;
	/** はじめの何回の詳細の取得を失敗させるか。 */
	failCards?: number;
	/** ミュートした相手。 */
	mutedActors?: string[];
	locale?: string;
};

async function mock(
	page: Page,
	{
		author = 'full',
		noSimilar = false,
		failCards = 0,
		mutedActors = [],
		locale = 'ja',
	}: MockOptions = {},
) {
	const cardRequests: string[] = [];
	const commentRequests: string[] = [];
	await page.addInitScript((value) => localStorage.setItem('nagi-locale', value), locale);
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#8ce"/></svg>',
		}),
	);
	await page.route('**/api/blob/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle cx="4" cy="4" r="4" fill="#e9a"/></svg>',
		}),
	);
	await page.route('**/xrpc/**', (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop() ?? '';
		if (method === 'com.suibari.nagi.getEmojiGuide')
			return route.fulfill({ json: { recent: RECENT, popular: POPULAR } });
		if (method === 'com.suibari.nagi.getEmojiCard') {
			const uri = url.searchParams.get('uri') ?? '';
			cardRequests.push(uri);
			if (cardRequests.length <= failCards)
				return route.fulfill({ status: 500, json: { error: 'InternalServerError' } });
			const name = uri.split('/').pop() ?? '';
			return route.fulfill({
				json: {
					emoji: emoji(name),
					author: AUTHORS[author],
					...(name === 'plain' ? {} : { explanation: explained(name).explanation }),
					similar: noSimilar
						? []
						: [
								{ ...explained(`near${name}`, OTHER), count: 42, rank: 1 },
								{ ...explained('muted', OTHER), count: 7 },
								explained('bymuted', 'did:plc:muted'),
								explained('dog'),
							],
				},
			});
		}
		if (method === 'com.suibari.nagi.getEmojiComments') {
			const uri = url.searchParams.get('uri') ?? '';
			commentRequests.push(uri);
			return route.fulfill({
				json: {
					items: [
						{
							$type: 'com.suibari.nagi.getEmojiComments#commentView',
							uri: `at://${OTHER}/com.suibari.nagi.emojiExplanationComment/c1`,
							cid: 'bafy-c1',
							author: { did: OTHER, handle: 'someone.example', displayName: 'だれか' },
							text: `${uri.split('/').pop()}へのコメント`,
							langs: ['ja'],
							createdAt: '2026-12-20T00:00:00Z',
						},
					],
				},
			});
		}
		if (method === 'com.suibari.nagi.getProfile')
			return route.fulfill({
				json: {
					profile: {
						did: MAKER,
						handle: 'maker.example',
						displayName: 'つくる人',
						tagline: '絵文字をつくっています。',
					},
					feed: { items: [] },
				},
			});
		if (method === 'com.suibari.nagi.getMutes')
			return route.fulfill({
				json: {
					actors: mutedActors.map((did) => ({ did, handle: 'muted.example' })),
					tags: [],
					contents: [
						{
							subjectType: 'emoji',
							subject: emoji('muted', OTHER).uri,
							createdAt: '2026-12-20T00:00:00Z',
						},
					],
				},
			});
		return route.fulfill({ json: { generations: [], items: [], records: [] } });
	});
	return { cardRequests, commentRequests };
}

async function signIn(page: Page) {
	await expect(page.locator('.emoji-custom-section .signed-out-notice')).toBeVisible({
		timeout: 20_000,
	});
	await page.evaluate(async () => {
		// @ts-expect-error Vite resolves the browser module.
		const { session } = await import('/src/lib/oauth/session.svelte.ts');
		session.set({
			did: 'did:plc:emoji-guide',
			getTokenInfo: async () => ({ scope: 'atproto' }),
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
		});
	});
	await expect(page.locator('.emoji-settings-tabs')).toBeVisible();
	await expect(page.locator('.emoji-custom-section .signed-out-notice')).toHaveCount(0);
}

const recentItems = (page: Page) =>
	page.locator('#emoji-panel-guide [data-section="recent"] .emoji-guide-item');
const detailDialog = (page: Page) => page.getByRole('dialog', { name: /^:/ });
const similarNames = (dialog: Locator) => dialog.locator('[data-part="similar"] .similar-name');

test('一覧では詳細を引かず、くわしくでダイアログを開いて1回だけ引く。一覧の位置はずれない（EMOJI-11・EMOJI-16）', async ({
	page,
}) => {
	const { cardRequests } = await mock(page);
	await page.goto('/emoji?tab=guide');
	// dev サーバーの初回のコンパイルを待つ。
	await expect(recentItems(page)).toHaveCount(3, { timeout: 20_000 });
	expect(cardRequests).toEqual([]);
	const card = recentItems(page).first();
	const before = await card.boundingBox();
	const scroll = await page.evaluate(() => window.scrollY);

	await card.getByRole('button', { name: ':cat: をくわしく見る' }).click();
	const dialog = detailDialog(page);
	await expect(dialog).toHaveAccessibleName(':cat:');
	await expect(dialog.locator('[data-part="similar"]')).toBeVisible();
	expect(cardRequests).toEqual([emoji('cat').uri]);
	expect(await card.boundingBox()).toEqual(before);
	expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
	// 背景は統一の半透明の黒、パネルは不透明。
	expect(await dialog.evaluate((el) => getComputedStyle(el, '::backdrop').backgroundColor)).toBe(
		'rgba(0, 0, 0, 0.45)',
	);
	expect(await dialog.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toMatch(
		/rgba\(.*, 0(\.\d+)?\)$/,
	);

	// 見出し → 作者 → 解説 → 似た絵文字の順。
	const ys = await Promise.all(
		[
			dialog.getByRole('heading', { name: ':cat:' }),
			dialog.locator('[data-part="author"]'),
			dialog.locator('[data-part="explanation"]'),
			dialog.locator('[data-part="similar"]'),
		].map(async (part) => (await part.boundingBox())?.y ?? -1),
	);
	expect(ys.every((y) => y >= 0)).toBe(true);
	expect(ys).toEqual([...ys].sort((a, b) => a - b));
	await expect(dialog.locator('[data-part="explanation"]')).toContainText('catの解説だよ');

	// 似た絵文字は応答の順のまま（自身は除く）。回数・順位は出さない。
	await expect(similarNames(dialog)).toHaveText([':nearcat:', ':muted:', ':bymuted:', ':dog:']);
	await expect(dialog).not.toContainText(/42|\d+\s*位|\d+\s*回/);
	// 詳細はURLに残さない。
	expect(page.url()).not.toContain('cat');

	await dialog.getByRole('button', { name: '閉じる' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(card.getByRole('button', { name: ':cat: をくわしく見る' })).toBeFocused();
});

test('作者行は「作者: アバター 表示名 @handle」でプロフィールへリンクし、ホバーで名刺を出す（EMOJI-16）', async ({
	page,
}) => {
	await mock(page);
	await page.goto('/emoji?tab=guide');
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const author = detailDialog(page).locator('[data-part="author"]');
	await expect(author).toHaveText(/作者:\s*つくる人\s*@maker\.example/);
	const nameLink = author.getByRole('link', { name: 'つくる人' });
	await expect(nameLink).toHaveAttribute('href', `/profile/${MAKER}`);
	await expect(author.getByRole('link', { name: '@maker.example', exact: true })).toHaveAttribute(
		'href',
		`/profile/${MAKER}`,
	);
	await expect(author.locator('img')).toHaveCount(1);
	await nameLink.hover();
	const hoverCard = detailDialog(page).locator('.hover-card');
	await expect(hoverCard).toBeVisible();
	await expect(hoverCard).toContainText('つくる人');
	await nameLink.click();
	await expect(page).toHaveURL(new RegExp(`/profile/${MAKER}$`));
});

test('表示名が無ければアバターと @handle だけを出す（EMOJI-16）', async ({ page }) => {
	await mock(page, { author: 'nameless' });
	await page.goto('/emoji?tab=guide');
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const author = detailDialog(page).locator('[data-part="author"]');
	// アバター（画像が無いときは頭文字）と @handle だけで、表示名は出さない。
	await expect(author).not.toContainText('つくる人');
	await expect(author.getByRole('link')).toHaveCount(2);
	await expect(author.getByRole('link', { name: '@maker.example', exact: true })).toHaveAttribute(
		'href',
		`/profile/${MAKER}`,
	);
	await expect(
		author.getByRole('link', { name: '作者 @maker.example のプロフィールを見る' }),
	).toHaveAttribute('href', `/profile/${MAKER}`);
});

test('作者が停止・凍結なら「作者: 停止中のアカウント」だけを出す（EMOJI-16）', async ({ page }) => {
	await mock(page, { author: 'inactive' });
	await page.goto('/emoji?tab=guide');
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const author = detailDialog(page).locator('[data-part="author"]');
	await expect(author).toHaveText('作者: 停止中のアカウント');
	await expect(author.getByRole('link')).toHaveCount(0);
	await expect(author.locator('img')).toHaveCount(0);
});

test('作者が削除済み・handle未解決なら作者行を出さず、DIDも出さない（EMOJI-16）', async ({
	page,
}) => {
	await mock(page, { author: 'gone' });
	await page.goto('/emoji?tab=guide');
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const dialog = detailDialog(page);
	await expect(dialog.locator('[data-part="similar"]')).toBeVisible();
	await expect(dialog.locator('[data-part="author"]')).toHaveCount(0);
	await expect(dialog).not.toContainText('did:plc');
});

test('ミュートした相手が作者なら作者行を出さず、似た絵文字からミュートした絵文字と相手の絵文字を除く（EMOJI-17）', async ({
	page,
}) => {
	await mock(page, { mutedActors: [MAKER, 'did:plc:muted'] });
	await page.goto('/emoji');
	await signIn(page);
	await page.getByRole('tab', { name: 'えもじずかん' }).click();
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const dialog = detailDialog(page);
	await expect(dialog.locator('[data-part="explanation"]')).toBeVisible();
	await expect(dialog.locator('.loading')).toHaveCount(0);
	await expect(dialog.locator('[data-part="author"]')).toHaveCount(0);
	await expect(dialog).not.toContainText('つくる人');
	await expect(similarNames(dialog)).toHaveText([':nearcat:']);
});

test('似た絵文字を押すと、その絵文字の詳細に切り替えて1回引く（EMOJI-16）', async ({ page }) => {
	const { cardRequests } = await mock(page);
	await page.goto('/emoji?tab=guide');
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const dialog = detailDialog(page);
	await dialog.getByRole('button', { name: ':dog: の詳細に切り替える' }).click();
	await expect(dialog.getByRole('heading', { name: ':dog:' })).toBeVisible();
	await expect(dialog.locator('[data-part="explanation"]')).toContainText('dogの解説だよ');
	await expect(similarNames(dialog)).toHaveText([':neardog:', ':muted:', ':bymuted:']);
	expect(cardRequests).toEqual([emoji('cat').uri, emoji('dog').uri]);
});

test('似た絵文字が無ければ節ごと出さない（EMOJI-17）', async ({ page }) => {
	await mock(page, { noSimilar: true });
	await page.goto('/emoji?tab=guide');
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const dialog = detailDialog(page);
	await expect(dialog.locator('[data-part="author"]')).toBeVisible();
	await expect(dialog.locator('[data-part="similar"]')).toHaveCount(0);
	await expect(dialog).not.toContainText('似た絵文字');
	await expect(dialog.locator('[data-part="explanation"]')).toContainText('catの解説だよ');
});

test('取得に失敗しても解説は出し、似た絵文字の部分だけ失敗表示と再試行を出す（EMOJI-16）', async ({
	page,
}) => {
	const { cardRequests } = await mock(page, { failCards: 1 });
	await page.goto('/emoji?tab=guide');
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const dialog = detailDialog(page);
	await expect(dialog.getByRole('heading', { name: ':cat:' })).toBeVisible();
	await expect(dialog.locator('[data-part="explanation"]')).toContainText('catの解説だよ');
	const failure = dialog.locator('[data-part="failure"]');
	await expect(failure.getByRole('alert')).toContainText('似た絵文字を読み込めませんでした');
	await failure.getByRole('button', { name: 'もう一度' }).click();
	await expect(similarNames(dialog)).toHaveText([':nearcat:', ':muted:', ':bymuted:', ':dog:']);
	await expect(dialog.getByRole('alert')).toHaveCount(0);
	expect(cardRequests).toHaveLength(2);
});

test('解説の無い絵文字は解説と報告を出さない。英語表示では英語で出す', async ({ page }) => {
	await mock(page, { locale: 'en' });
	await page.goto('/emoji?tab=guide');
	await recentItems(page).nth(2).getByRole('button', { name: 'See details of :plain:' }).click();
	const dialog = detailDialog(page);
	await expect(dialog.locator('[data-part="author"]')).toHaveText(
		/Author:\s*つくる人\s*@maker\.example/,
	);
	await expect(dialog.locator('[data-part="explanation"]')).toHaveCount(0);
	await expect(dialog.getByRole('heading', { name: 'Similar emoji' })).toBeVisible();
	await expect(dialog.getByRole('button', { name: /Report/ })).toHaveCount(0);
});

test('詳細からお気に入りと解説の報告ができ、報告をEscで閉じても詳細は残る', async ({ page }) => {
	await mock(page);
	await page.goto('/emoji');
	await signIn(page);
	await page.getByRole('tab', { name: 'えもじずかん' }).click();
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const dialog = detailDialog(page);
	await dialog.getByRole('button', { name: 'お気に入りに追加 :cat:' }).click();
	await expect(dialog.getByRole('button', { name: 'お気に入りから外す :cat:' })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	await dialog.getByRole('button', { name: '解説を報告 :cat:' }).click();
	const report = page.getByRole('dialog', { name: 'この絵文字の解説を報告' });
	await expect(report).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(report).toHaveCount(0);
	await expect(dialog).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
});

test('詳細の似た絵文字の後にコメント欄を出し、似た絵文字へ切り替えるとその絵文字のコメントを引く（EMOJI-18）', async ({
	page,
}) => {
	const { commentRequests } = await mock(page);
	await page.goto('/emoji?tab=guide');
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click({ timeout: 20_000 });
	const dialog = detailDialog(page);
	const comments = dialog.getByTestId('emoji-comments');
	await expect(comments).toContainText('catへのコメント');
	const [similarY, commentsY] = await Promise.all(
		[dialog.locator('[data-part="similar"]'), comments].map(
			async (part) => (await part.boundingBox())?.y ?? -1,
		),
	);
	expect(commentsY).toBeGreaterThan(similarY);
	// 未ログインでは入力欄の代わりにログインを案内する。
	await expect(comments.getByRole('textbox')).toHaveCount(0);
	await expect(comments.getByRole('button', { name: /ログイン/ })).toBeVisible();

	await dialog.getByRole('button', { name: /:nearcat: の詳細/ }).click();
	await expect(comments).toContainText('nearcatへのコメント');
	expect(commentRequests).toEqual([emoji('cat').uri, emoji('nearcat', OTHER).uri]);
});

test('今の解説が無い絵文字の詳細にはコメント欄を出さない（EMOJI-18）', async ({ page }) => {
	const { commentRequests } = await mock(page);
	await page.goto('/emoji?tab=guide');
	await recentItems(page)
		.nth(2)
		.getByRole('button', { name: /くわしく/ })
		.click({ timeout: 20_000 });
	const dialog = detailDialog(page);
	await expect(dialog.locator('[data-part="similar"]')).toBeVisible();
	await expect(dialog.getByTestId('emoji-comments')).toHaveCount(0);
	expect(commentRequests).toEqual([]);
});

test('詳細の中でコメントの通報を開き、Escで閉じても詳細は残る（MOD-11）', async ({ page }) => {
	await mock(page);
	await page.goto('/emoji');
	await signIn(page);
	await page.getByRole('tab', { name: 'えもじずかん' }).click();
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const dialog = detailDialog(page);
	const comments = dialog.getByTestId('emoji-comments');
	await comments.getByRole('button', { name: '通報' }).click();
	const report = page.getByRole('dialog', { name: 'このコメントを運営に伝える' });
	await expect(report).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(report).toHaveCount(0);
	await expect(dialog).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
});

test('/emoji の中で開いた詳細と通報の入力欄に、ページ本体のフォーム用の字の太さや余白を当てない（#497）', async ({
	page,
}) => {
	await mock(page);
	await page.goto('/emoji');
	await signIn(page);
	await page.getByRole('tab', { name: 'えもじずかん' }).click();
	await recentItems(page)
		.first()
		.getByRole('button', { name: /くわしく/ })
		.click();
	const dialog = detailDialog(page);
	const comment = dialog.getByRole('textbox', { name: 'この絵文字へのコメント' });
	await expect(comment).toBeVisible();
	const weights = await comment.evaluate((el) => ({
		dialog: getComputedStyle(el.closest('dialog')!).fontWeight,
		label: getComputedStyle(el.closest('label')!).fontWeight,
		input: getComputedStyle(el).fontWeight,
		placeholder: getComputedStyle(el, '::placeholder').fontWeight,
	}));
	expect(weights).toEqual({
		dialog: weights.dialog,
		label: weights.dialog,
		input: weights.dialog,
		placeholder: weights.dialog,
	});
	await expect(comment.locator('xpath=ancestor::label[1]')).toHaveCSS('margin-top', '0px');

	await dialog.getByTestId('emoji-comments').getByRole('button', { name: '通報' }).click();
	const report = page.getByRole('dialog', { name: 'このコメントを運営に伝える' });
	const reason = report.getByRole('radio').first();
	await expect(reason).toBeVisible();
	await expect(reason.locator('xpath=ancestor::label[1]')).toHaveCSS('margin-top', '0px');
	await expect(reason.locator('xpath=ancestor::label[1]')).toHaveCSS('font-weight', weights.dialog);
});
