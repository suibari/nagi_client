import { expect, test, type Page } from '@playwright/test';

// えもじずかんのコメント（EMOJI-18・EMOJI-20）・以前の解説（EMOJI-19）・通報（MOD-11）。
// 部品は /dev/e2e/emoji-comments の枠で確かめる（詳細ダイアログへの組み込みは emoji-guide-details.spec.ts）。
// AppView と PDS はすべてモック。
test.use({ locale: 'ja-JP' });

const EMOJI = 'at://did:plc:emoji-maker/blue.moji.collection.item/neko';
const VIEWER = 'did:plc:comment-viewer';
const COLLECTION = 'com.suibari.nagi.emojiExplanationComment';
// PDS の応答は @atproto/api が形式を確かめるので、本物の形の CID を使う。
const NEW_CID = 'bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a';
const author = (did: string, name: string) => ({
	did,
	handle: `${did.split(':').pop()}.nagi.example`,
	displayName: name,
});
const comment = (
	did: string,
	name: string,
	rkey: string,
	text: string,
	extra: Record<string, unknown> = {},
) => ({
	$type: 'com.suibari.nagi.getEmojiComments#commentView',
	uri: `at://${did}/${COLLECTION}/${rkey}`,
	cid: `bafy-${rkey}`,
	author: author(did, name),
	text,
	langs: ['ja'],
	createdAt: '2026-12-20T03:00:00.000Z',
	...extra,
});
const update = (updatedAt: string, ...replaced: Record<string, unknown>[]) => ({
	$type: 'com.suibari.nagi.getEmojiComments#explanationUpdate',
	updatedAt,
	replaced,
});
const version = (cid: string, extra: Record<string, unknown> = {}) => ({
	cid,
	publishedAt: '2026-12-01T00:00:00.000Z',
	replacedAt: '2026-12-10T00:00:00.000Z',
	withdrawn: false,
	previousImage: false,
	...extra,
});

const FIRST_PAGE = {
	items: [
		comment('did:plc:aoi', 'あおい', 'c1', 'まるくなってるのがかわいい'),
		update(
			'2026-12-10T00:00:00.000Z',
			version('bafy-v2', { previousImage: true }),
			version('bafy-v1', { withdrawn: true }),
		),
		comment('did:plc:midori', 'みどり', 'c2', '元ネタはこちら https://example.com/neko'),
		comment(VIEWER, 'わたし', 'c3', '自分のコメント'),
		comment('did:plc:sora', 'Sora', 'c4', 'So cute when it sleeps', { langs: ['en'] }),
		comment('did:plc:nolang', 'ことば', 'c5', 'langs の無いコメント', { langs: undefined }),
	],
	cursor: 'page-2',
};
const SECOND_PAGE = {
	items: [
		comment('did:plc:kumo', 'くも', 'c6', '2ページ目のコメント'),
		update('2026-12-21T00:00:00.000Z', version('bafy-v3')),
	],
};

type State = {
	listCalls: string[];
	historyCalls: string[];
	created: Record<string, unknown>[];
	deleted: Record<string, unknown>[];
	ensured: Record<string, unknown>[];
	reports: Record<string, unknown>[];
	translated: string[];
};

async function mock(
	page: Page,
	options: { createStatus?: { status: number; json: unknown }; mutedDid?: string } = {},
) {
	const state: State = {
		listCalls: [],
		historyCalls: [],
		created: [],
		deleted: [],
		ensured: [],
		reports: [],
		translated: [],
	};
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', localStorage.getItem('nagi-locale') ?? 'ja');
	});
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="64" cy="64" r="60" fill="#f6a"/></svg>',
		}),
	);
	await page.route('**/xrpc/**', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const method = url.pathname.split('/').pop();
		const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
		switch (method) {
			case 'com.suibari.nagi.getEmojiComments': {
				expect(url.searchParams.get('uri')).toBe(EMOJI);
				const cursor = url.searchParams.get('cursor') ?? '';
				state.listCalls.push(cursor);
				return json(cursor === 'page-2' ? SECOND_PAGE : FIRST_PAGE);
			}
			case 'com.suibari.nagi.getEmojiExplanationHistory': {
				const cid = url.searchParams.get('cid')!;
				state.historyCalls.push(cid);
				return json({
					uri: EMOJI,
					cid,
					withdrawn: false,
					previousImage: true,
					short: { ja: '前の短い解説', en: 'Earlier short' },
					long: {
						ja: '前の長い解説です。寝ているねこの絵文字でした。',
						en: 'The earlier long explanation.',
					},
				});
			}
			case 'com.suibari.nagi.translatePosts': {
				const { uris } = request.postDataJSON() as { uris: string[] };
				state.translated.push(...uris);
				return json({
					translations: uris.map((uri) => ({ uri, text: '寝ているときがかわいい' })),
					failures: [],
				});
			}
			case 'com.suibari.nagi.getProfile':
				return json({
					profile: {
						did: url.searchParams.get('actor'),
						handle: 'someone.nagi.example',
						displayName: 'あおい',
						tagline: 'ねこが好きです。',
					},
					feed: { items: [], hasMore: false },
				});
			case 'com.suibari.nagi.getMutes':
				return json({
					actors: options.mutedDid ? [author(options.mutedDid, 'みどり')] : [],
					tags: [],
				});
			case 'com.atproto.repo.createRecord': {
				const body = request.postDataJSON();
				state.created.push(body);
				if (options.createStatus)
					return json(options.createStatus.json, options.createStatus.status);
				return json({ uri: `at://${VIEWER}/${COLLECTION}/new1`, cid: NEW_CID });
			}
			case 'com.atproto.repo.deleteRecord':
				state.deleted.push(request.postDataJSON());
				return json({});
			case 'com.suibari.nagi.ensureRecord':
				state.ensured.push(request.postDataJSON());
				return json({});
			case 'com.suibari.nagi.createReport':
				state.reports.push(request.postDataJSON());
				return json({});
			default:
				return json({ items: [], cards: [], folders: [], uris: [], drafts: [] });
		}
	});
	return state;
}

const section = (page: Page) => page.getByTestId('emoji-comments');
const comments = (page: Page) => section(page).getByTestId('emoji-comment');

/** 枠を開き、dev サーバーの初回のコンパイルと最初の一覧を待つ（並列だと読み込みだけで数秒かかる）。 */
async function open(page: Page, url: string) {
	await page.goto(url);
	await expect(page.getByRole('heading', { name: ':neko:' })).toBeVisible({ timeout: 20_000 });
	if (!url.includes('explanation=0'))
		await expect(comments(page).first()).toBeVisible({ timeout: 20_000 });
}

test('未ログインでは書かれた順に読め、入力欄の代わりにログインを案内する（EMOJI-18）', async ({
	page,
}) => {
	const state = await mock(page);
	await open(page, '/dev/e2e/emoji-comments');
	await expect(section(page).getByRole('heading', { name: 'コメント' })).toBeVisible();
	await expect(comments(page)).toHaveCount(5);
	await expect(comments(page).nth(0)).toContainText('まるくなってるのがかわいい');
	await expect(comments(page).nth(1)).toContainText('元ネタはこちら');
	// 区切りは1件目と2件目のあいだ。
	const order = await section(page)
		.locator('[data-testid="emoji-comment"], [data-testid="emoji-explanation-update"]')
		.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')));
	expect(order.slice(0, 3)).toEqual(['emoji-comment', 'emoji-explanation-update', 'emoji-comment']);
	// URL はリンクにしない。
	await expect(comments(page).nth(1).locator('a[href^="https://example.com"]')).toHaveCount(0);
	// 件数を出さない。
	await expect(section(page)).not.toContainText(/\d+\s*件/);
	await expect(section(page).getByText('コメントを書くには、ログインしてください。')).toBeVisible();
	await expect(section(page).getByRole('button', { name: 'ログイン' })).toBeVisible();
	await expect(section(page).getByTestId('emoji-comment-form')).toHaveCount(0);
	await expect(section(page).getByRole('button', { name: '通報' })).toHaveCount(0);
	await expect(section(page).getByRole('button', { name: '削除' })).toHaveCount(0);
	expect(state.listCalls).toEqual(['']);

	await section(page).getByRole('button', { name: 'ログイン' }).click();
	await expect(page).toHaveURL(/\/login/);
	expect(await page.evaluate(() => localStorage.getItem('nagi.oauth.return-to'))).toBe(
		'/dev/e2e/emoji-comments',
	);
});

test('今の解説が無い絵文字にはコメント欄を出さず、問い合わせない（EMOJI-18）', async ({ page }) => {
	const state = await mock(page);
	await open(page, '/dev/e2e/emoji-comments?explanation=0&login=1');
	await expect(page.getByRole('heading', { name: ':neko:' })).toBeVisible();
	await page.waitForTimeout(300);
	await expect(section(page)).toHaveCount(0);
	expect(state.listCalls).toEqual([]);
});

test('もっと見るで続きを末尾に足し、続きが無くなったら出さない（EMOJI-18）', async ({ page }) => {
	const state = await mock(page);
	await open(page, '/dev/e2e/emoji-comments');
	await expect(comments(page)).toHaveCount(5);
	await section(page).getByRole('button', { name: 'もっと見る' }).click();
	await expect(comments(page)).toHaveCount(6);
	await expect(comments(page).last()).toContainText('2ページ目のコメント');
	await expect(section(page).getByTestId('emoji-explanation-update')).toHaveCount(2);
	await expect(section(page).getByRole('button', { name: 'もっと見る' })).toHaveCount(0);
	expect(state.listCalls).toEqual(['', 'page-2']);
});

test('以前の解説は既定で閉じ、開いたときだけ引く。取り下げた版は開けない（EMOJI-19）', async ({
	page,
}) => {
	const state = await mock(page);
	await open(page, '/dev/e2e/emoji-comments');
	const separator = section(page).getByTestId('emoji-explanation-update').first();
	await expect(separator).toContainText('解説が更新されました');
	await expect(separator).toContainText('運営が取り下げた解説です');
	const toggles = separator.getByRole('button', { name: /以前の解説/ });
	await expect(toggles).toHaveCount(1);
	await expect(toggles).toHaveAttribute('aria-expanded', 'false');
	await expect(toggles).toContainText('2026/12/01');
	await expect(toggles).toContainText('2026/12/10');
	expect(state.historyCalls).toEqual([]);

	await toggles.click();
	await expect(toggles).toHaveAttribute('aria-expanded', 'true');
	const previous = separator.getByTestId('emoji-previous-explanation');
	await expect(previous).toContainText('いまの解説ではありません');
	await expect(previous).toContainText('前の画像についての解説です');
	await expect(previous).toContainText('前の長い解説です。');
	expect(state.historyCalls).toEqual(['bafy-v2']);

	await toggles.click();
	await expect(previous).toHaveCount(0);
});

test('コメントを書くと自分にだけ仮に出し、削除できる（EMOJI-20・API-43）', async ({ page }) => {
	const state = await mock(page);
	await open(page, '/dev/e2e/emoji-comments?login=1');
	const form = section(page).getByTestId('emoji-comment-form');
	await expect(form).toContainText(
		'コメントはご自身のサーバーに保存されます。Nagiで非表示になっても、保存先には残ります。',
	);
	await expect(form).not.toContainText('PDS');
	await form.getByRole('textbox').fill('  ねむそうでかわいい  ');
	await form.getByRole('button', { name: 'コメントする' }).click();

	await expect.poll(() => state.created.length).toBe(1);
	expect(state.created[0]).toMatchObject({
		repo: VIEWER,
		collection: COLLECTION,
		record: { $type: COLLECTION, subject: EMOJI, text: 'ねむそうでかわいい', langs: ['ja'] },
	});
	expect(state.created[0].record).not.toHaveProperty('facets');
	await expect
		.poll(() => state.ensured)
		.toEqual([{ uri: `at://${VIEWER}/${COLLECTION}/new1`, cid: NEW_CID }]);
	await expect(form.getByRole('textbox')).toHaveValue('');
	const mine = comments(page).last();
	await expect(mine).toContainText('ねむそうでかわいい');
	await expect(mine).toContainText('確認が済むと、ほかの方にも表示されます');
	await expect(mine.getByRole('button', { name: '通報' })).toHaveCount(0);
	await expect(mine.getByRole('button', { name: /編集/ })).toHaveCount(0);

	await mine.getByRole('button', { name: '削除' }).click();
	await expect(mine).toContainText('このコメントを削除しますか？');
	await mine.getByRole('button', { name: '削除する' }).click();
	await expect
		.poll(() => state.deleted)
		.toEqual([{ repo: VIEWER, collection: COLLECTION, rkey: 'new1' }]);
	await expect(section(page).getByText('ねむそうでかわいい')).toHaveCount(0);
});

test('既存の自分のコメントには削除だけ、他人のコメントには通報だけを出す（EMOJI-20・MOD-11）', async ({
	page,
}) => {
	const state = await mock(page);
	await open(page, '/dev/e2e/emoji-comments?login=1');
	const own = comments(page).filter({ hasText: '自分のコメント' });
	await expect(own.getByRole('button', { name: '削除' })).toBeVisible();
	await expect(own.getByRole('button', { name: '通報' })).toHaveCount(0);
	const other = comments(page).first();
	await expect(other.getByRole('button', { name: '削除' })).toHaveCount(0);

	await other.getByRole('button', { name: '通報' }).click();
	const dialog = page.getByRole('dialog', { name: 'このコメントを運営に伝える' });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('checkbox')).toHaveCount(0);
	await dialog.getByRole('radio').first().check();
	await dialog.getByRole('button', { name: '送る' }).click();
	await expect.poll(() => state.reports.length).toBe(1);
	expect(state.reports[0]).toMatchObject({
		subject: { emojiComment: `at://did:plc:aoi/${COLLECTION}/c1` },
		reason: 'harassment',
	});
	await expect(comments(page).first()).toContainText('まるくなってるのがかわいい');
});

test('151書記素とバイト数の上限超えは送れない（EMOJI-20）', async ({ page }) => {
	const state = await mock(page);
	await open(page, '/dev/e2e/emoji-comments?login=1');
	const form = section(page).getByTestId('emoji-comment-form');
	const submit = form.getByRole('button', { name: 'コメントする' });
	const box = form.getByRole('textbox');

	await box.fill(`${'あ'.repeat(149)}👨‍👩‍👧‍👦`);
	await expect(form).toContainText('150 / 150');
	await expect(submit).toBeEnabled();

	await box.fill(`${'あ'.repeat(150)}👍🏽`);
	await expect(form).toContainText('長すぎます。150文字以内にしてください。');
	await expect(submit).toBeDisabled();

	await box.fill('👨‍👩‍👧‍👦'.repeat(61));
	await expect(form).toContainText('長すぎます。');
	await expect(submit).toBeDisabled();

	await box.fill('   ');
	await expect(submit).toBeDisabled();
	expect(state.created).toEqual([]);
});

test('コメントの権限が無いセッションには、書く前に再認可を促す（EMOJI-20・AUTH-03）', async ({
	page,
}) => {
	const state = await mock(page);
	await open(
		page,
		`/dev/e2e/emoji-comments?login=1&scope=${encodeURIComponent('atproto repo?collection=com.suibari.nagi.post')}`,
	);
	const form = section(page).getByTestId('emoji-comment-form');
	await expect(form.getByText('コメントを書くには、ログイン権限の更新が必要です。')).toBeVisible();
	await expect(form.getByRole('button', { name: 'ログイン権限を更新' })).toBeVisible();
	await form.getByRole('textbox').fill('かわいい');
	await expect(form.getByRole('button', { name: 'コメントする' })).toBeDisabled();
	expect(state.created).toEqual([]);
});

test('書き込みが権限不足で断られたら、本文を残して再認可を促す（EMOJI-20）', async ({ page }) => {
	await mock(page, {
		createStatus: {
			status: 403,
			json: { error: 'ScopeMissingError', message: 'Missing required scope' },
		},
	});
	await open(page, '/dev/e2e/emoji-comments?login=1');
	const form = section(page).getByTestId('emoji-comment-form');
	await form.getByRole('textbox').fill('かわいい');
	await form.getByRole('button', { name: 'コメントする' }).click();
	await expect(form.getByText('コメントを書くには、ログイン権限の更新が必要です。')).toBeVisible();
	await expect(form.getByRole('textbox')).toHaveValue('かわいい');
	await expect(comments(page).filter({ hasText: '確認が済むと' })).toHaveCount(0);
});

test('送信に失敗したら本文を残して失敗を示す（EMOJI-20）', async ({ page }) => {
	await mock(page, { createStatus: { status: 500, json: { error: 'InternalServerError' } } });
	await open(page, '/dev/e2e/emoji-comments?login=1');
	const form = section(page).getByTestId('emoji-comment-form');
	await form.getByRole('textbox').fill('かわいい');
	await form.getByRole('button', { name: 'コメントする' }).click();
	await expect(form.getByRole('alert')).toContainText('コメントを送れませんでした。');
	await expect(form.getByRole('textbox')).toHaveValue('かわいい');
});

test('翻訳先と違う langs のコメントだけを訳し、自動翻訳と明記する（EMOJI-18・I18N-03〜05）', async ({
	page,
}) => {
	const state = await mock(page);
	await open(page, '/dev/e2e/emoji-comments');
	const english = comments(page).filter({ hasText: 'Sora' });
	await expect(english).toContainText('自動翻訳');
	await expect(english).toContainText('寝ているときがかわいい');
	await english.getByRole('button', { name: '原文を表示' }).click();
	await expect(english).toContainText('So cute when it sleeps');
	expect(state.translated).toEqual([`at://did:plc:sora/${COLLECTION}/c4`]);
	await expect(comments(page).filter({ hasText: 'langs の無いコメント' })).not.toContainText(
		'自動翻訳',
	);
});

test('アバターにホバーで名刺、クリックでプロフィールへ移る（EMOJI-18）', async ({ page }) => {
	await mock(page);
	await open(page, '/dev/e2e/emoji-comments');
	const avatar = comments(page).first().locator('a.avatar-link');
	await expect(avatar).toHaveAttribute('href', '/profile/did:plc:aoi');
	await avatar.hover();
	await expect(page.locator('.hover-card')).toBeVisible();
	await expect(page.locator('.hover-card')).toContainText('ねこが好きです。');
	await avatar.click();
	await expect(page).toHaveURL(/\/profile\/did:plc:aoi$/);
});

test('ミュートした人のコメントは出さず、続いた区切りは1つにまとめる（EMOJI-18・EMOJI-19）', async ({
	page,
}) => {
	await mock(page, { mutedDid: 'did:plc:aoi' });
	await open(page, '/dev/e2e/emoji-comments?login=1');
	await expect(comments(page).first()).toContainText('元ネタはこちら');
	await expect(section(page).getByText('まるくなってるのがかわいい')).toHaveCount(0);
	// 先頭のコメントが消えたので、その後の区切りは出さない。
	const first = await section(page)
		.locator('[data-testid="emoji-comment"], [data-testid="emoji-explanation-update"]')
		.first()
		.getAttribute('data-testid');
	expect(first).toBe('emoji-comment');
});

test('英語表示（EMOJI-18）', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'en'));
	await mock(page);
	await open(page, '/dev/e2e/emoji-comments');
	await expect(section(page).getByRole('heading', { name: 'Comments' })).toBeVisible();
	await expect(section(page)).toContainText('The explanation was updated');
	await expect(section(page)).toContainText('Please log in to write a comment.');
});

test.describe('タッチ', () => {
	test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

	test('アバターをタップするとプロフィールへ移る（EMOJI-18）', async ({ page }) => {
		await mock(page);
		await open(page, '/dev/e2e/emoji-comments');
		await comments(page).first().locator('a.avatar-link').tap();
		await expect(page).toHaveURL(/\/profile\/did:plc:aoi$/);
	});
});
