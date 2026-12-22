import { expect, test, type Page } from '@playwright/test';

test.use({ timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });

const did = 'did:plc:playwright-blog-writer';
const documentUri = `at://${did}/site.standard.document/playwright`;
const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';

type MockBlog = { author: string; tags: string[] };

async function mockXrpc(page: Page, blogs: MockBlog[] = []) {
	const saved: Record<string, unknown>[] = [];
	await page.route('**/xrpc/**', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const method = url.pathname.split('/').pop();
		const json = (body: unknown) =>
			route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

		if (method === 'com.suibari.nagi.listIndexableBlogs') {
			await json({
				items: blogs.map((blog, index) => ({
					uri: `at://${blog.author}/site.standard.document/tag${index}`,
					text: `# 記事${index}`,
					createdAt: `2026-11-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
					indexedAt: `2026-11-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
					author: { did: blog.author, handle: 'writer.test' },
					tags: blog.tags,
				})),
				hasMore: false,
			});
			return;
		}
		if (method === 'com.suibari.nagi.generatePostAssist') {
			await json({ message: 'いい書き出しだね！' });
			return;
		}
		if (method === 'com.atproto.repo.getRecord') {
			await json({
				uri: documentUri,
				cid,
				value: {
					$type: 'site.standard.document',
					site: `at://${did}/site.standard.publication/self`,
					path: '/playwright',
					title: '変更前のタイトル',
					publishedAt: '2026-09-13T00:00:00.000Z',
					tags: ['本文タグ', '既存タグ'],
					nagi: {
						$type: 'com.suibari.nagi.post',
						text: '# 変更前のタイトル\n\n変更前のブログ本文 #本文タグ',
						createdAt: '2026-09-13T00:00:00.000Z',
					},
				},
			});
			return;
		}
		if (method === 'com.atproto.repo.putRecord') {
			saved.push(request.postDataJSON() as Record<string, unknown>);
			await json({ uri: documentUri, cid });
			return;
		}
		if (method === 'com.suibari.nagi.ensureRecord') {
			await json({ uri: documentUri, cid, indexed: true });
			return;
		}
		if (method === 'com.suibari.nagi.getDrafts') {
			await json({ drafts: [] });
			return;
		}
		await json({ items: [], folders: [], uris: [] });
	});
	return saved;
}

test('PCでは本文の右におたすけを置き、入力欄に重ねない', async ({ page }) => {
	await mockXrpc(page);
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.clock.install();
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/e2e/blog-write');

	await expect(page.getByRole('heading', { name: 'ブログを書く' })).toBeVisible();
	await expect(page.getByRole('tab')).toHaveCount(0);
	await page.locator('.blog-write .cm-content').fill('今日は');
	await page.clock.runFor(4600);
	const assist = page.locator('.composer-side .composer-assist.inline');
	await expect(assist).toContainText('いい書き出しだね！');
	const assistBox = await assist.boundingBox();
	const mainBox = await page.locator('.blog-write .composer-main').boundingBox();
	expect(assistBox).not.toBeNull();
	expect(mainBox).not.toBeNull();
	expect(assistBox!.x).toBeGreaterThanOrEqual(mainBox!.x + mainBox!.width);
});

test('執筆ページでもおたすけの絵文字の候補を押すと、本文のカーソル位置に入れる', async ({
	page,
}) => {
	await mockXrpc(page);
	// 後から足した route が先に当たる。
	await page.route('**/xrpc/com.suibari.nagi.generatePostAssist', (route) =>
		route.fulfill({
			json: {
				message: 'いい書き出しだね！',
				emojis: [
					{
						emoji: {
							uri: 'at://did:plc:emoji-author/blue.moji.collection.item/sora',
							cid: 'bafyreisora',
							did: 'did:plc:emoji-author',
							name: ':sora:',
							url: 'https://emoji.test/sora.png',
							mediaType: 'image/png',
						},
						explanation: { ja: '空を見上げる気持ちです。', en: 'Looking up at the sky.' },
					},
				],
			},
		}),
	);
	await page.route('https://emoji.test/**', (route) =>
		route.fulfill({ path: 'static/bot_icon_trans.png', contentType: 'image/png' }),
	);
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.clock.install();
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/e2e/blog-write');
	const editor = page.locator('.blog-write .cm-content');
	await editor.fill('今日は');
	await page.clock.runFor(4600);
	const candidate = page
		.locator('.composer-side .composer-assist.inline')
		.getByTestId('composer-assist-emoji');
	await expect(candidate).toContainText('空を見上げる気持ちです。');
	await candidate.click();
	await expect
		.poll(() =>
			editor.evaluate((element) =>
				[...element.querySelectorAll('.cm-line')].map((line) => line.textContent).join('\n'),
			),
		)
		.toContain('今日は:sora:');
	await expect(editor).toBeFocused();
});

test('スマホ幅ではおたすけを下に出し、その高さぶんページ下に余白を取る', async ({ page }) => {
	await mockXrpc(page);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.clock.install();
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/e2e/blog-write');

	await page.locator('.blog-write .cm-content').fill('今日は');
	await page.clock.runFor(4600);
	const assist = page.locator('body > .composer-assist');
	await expect(assist).toContainText('いい書き出しだね！');
	const height = (await assist.boundingBox())!.height;
	await expect
		.poll(() =>
			page
				.locator('.blog-write')
				.evaluate((node) => parseFloat(getComputedStyle(node).paddingBottom)),
		)
		.toBeCloseTo(height, 0);
	await expect(page.locator('.blog-write-submit')).toBeVisible();
});

test('書きかけのまま離れようとしたら確認し、取り消せば残る', async ({ page }) => {
	await mockXrpc(page);
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/e2e/blog-write');

	const leave = page.getByRole('link', { name: '別のページへ' });
	await page.getByPlaceholder('タイトルを入力…').fill('今日のこと');

	const messages: string[] = [];
	let answer: 'dismiss' | 'accept' = 'dismiss';
	page.on('dialog', (dialog) => {
		messages.push(dialog.message());
		void (answer === 'accept' ? dialog.accept() : dialog.dismiss());
	});
	await leave.click();
	await expect
		.poll(() => messages)
		.toEqual(['保存していない変更があります。このページを離れますか？']);
	await expect(page).toHaveURL(/\/dev\/e2e\/blog-write$/);
	await expect(page.getByPlaceholder('タイトルを入力…')).toHaveValue('今日のこと');

	answer = 'accept';
	await leave.click();
	await expect(page).toHaveURL(/\/dev\/e2e\/post-assist$/);
});

test('編集でも同じページでタグを付け替えて保存し、記事ページへ移る', async ({ page }) => {
	const saved = await mockXrpc(page);
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/e2e/blog-write?edit');

	await expect(page.getByRole('heading', { name: 'ブログを編集' })).toBeVisible();
	await expect(page.getByPlaceholder('タイトルを入力…')).toHaveValue('変更前のタイトル');
	await expect(page.locator('.blog-write .cm-content')).not.toContainText('変更前のタイトル');
	// 本文のハッシュタグはメタ欄に重ねて出さない。
	await expect(page.locator('.article-tag')).toHaveText(['既存タグ']);
	// 編集では届け先・下書き・botたんの反応を変えない。
	await expect(page.locator('.blog-write .scope-button')).toHaveCount(0);
	await expect(page.locator('.blog-write .draft-control')).toHaveCount(0);

	await page.getByRole('button', { name: 'タグ「既存タグ」を外す' }).click();
	const tagInput = page.getByRole('textbox', { name: 'タグ' });
	await tagInput.fill('新しいタグ');
	await tagInput.press('Enter');
	await page.locator('.blog-write .composer-foot').getByRole('button', { name: '保存' }).click();

	await page.waitForURL(/\/blog\/did:plc:playwright-blog-writer\/playwright$/, {
		waitUntil: 'commit',
	});
	const put = saved.find((body) => body.collection === 'site.standard.document');
	expect(put).toMatchObject({
		rkey: 'playwright',
		record: {
			title: '変更前のタイトル',
			tags: ['本文タグ', '新しいタグ'],
			nagi: { text: '# 変更前のタイトル\n\n変更前のブログ本文 #本文タグ' },
		},
	});
});

test('Nagi投稿のOGPが1MBを超えてもブログのカードに画像を表示する', async ({ page }) => {
	await mockXrpc(page);
	await page.route('**/xrpc/com.atproto.repo.listRecords?**', (route) =>
		route.fulfill({ json: { records: [] } }),
	);
	const rkey = 'image-preview';
	const postUrl = `https://nagi.suibari.com/thread/${did}/${rkey}`;
	const image = `https://nagi.suibari.com/api/post-card?v=2&kind=post&did=${encodeURIComponent(did)}&rkey=${rkey}`;
	await page.route('**/xrpc/com.suibari.nagi.getLinkMetadata?**', (route) =>
		route.fulfill({ json: { uri: postUrl, title: '画像付きの投稿', image } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.getLinkThumbnail?**', (route) =>
		route.fulfill({ status: 413, json: { error: 'response_too_large' } }),
	);
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', 'ja');
		const imageSizes = new Map<string, number>();
		Reflect.set(window, 'testImageSizes', imageSizes);
		const createObjectURL = URL.createObjectURL.bind(URL);
		URL.createObjectURL = (object) => {
			const url = createObjectURL(object);
			if (object instanceof Blob) imageSizes.set(url, object.size);
			return url;
		};
		const fetchOriginal = window.fetch.bind(window);
		window.fetch = async (input, init) => {
			if (typeof input !== 'string' || !input.startsWith('/api/post-card?'))
				return fetchOriginal(input, init);
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 768;
			const context = canvas.getContext('2d')!;
			const pixels = context.createImageData(canvas.width, canvas.height);
			let seed = 42;
			for (let offset = 0; offset < pixels.data.length; offset++) {
				seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
				pixels.data[offset] = offset % 4 === 3 ? 255 : seed >>> 24;
			}
			context.putImageData(pixels, 0, 0);
			const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
			if (!blob || blob.size <= 1_000_000) throw new Error('Test image must exceed 1 MB');
			return new Response(blob);
		};
	});
	await page.goto('/dev/e2e/blog-write');
	await page.getByPlaceholder('タイトルを入力…').fill('リンクカードのテスト');
	await page.locator('.blog-write .cm-content').pressSequentially(postUrl);

	const card = page.locator('.composer-embed-card');
	await expect(card).toContainText('画像付きの投稿');
	const preview = card.locator('img');
	await expect(preview).toBeVisible();
	const thumbnail = await preview.evaluate(async (element: HTMLImageElement) => {
		await element.decode();
		const imageSizes = Reflect.get(window, 'testImageSizes') as Map<string, number>;
		return { size: imageSizes.get(element.src), width: element.naturalWidth };
	});
	expect(thumbnail.size).toBeLessThanOrEqual(1_000_000);
	expect(thumbnail.width).toBeGreaterThan(0);
});

const tagBlogs: MockBlog[] = [
	{ author: did, tags: ['ゲーム日記'] },
	{ author: did, tags: ['ゲーム日記', '読書'] },
	{ author: 'did:plc:other-a', tags: ['日常'] },
	{ author: 'did:plc:other-b', tags: ['日常'] },
	{ author: 'did:plc:other-c', tags: ['日常', '日記'] },
	{ author: 'did:plc:other-a', tags: ['料理'] },
];

test('タグ欄に入力前から自分のタグとよく使われているタグを出し、押すと付く', async ({ page }) => {
	await mockXrpc(page, tagBlogs);
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/e2e/blog-write');

	const own = page.getByRole('group', { name: 'あなたのタグ' });
	const popular = page.getByRole('group', { name: 'よく使われているタグ' });
	await expect(own.getByRole('button')).toHaveText(['ゲーム日記', '読書']);
	// 3件以上の記事に付いたタグだけ。2件以下（日記・料理）は入力前には出さない。
	await expect(popular.getByRole('button')).toHaveText(['日常']);

	await own.getByRole('button', { name: 'タグ「読書」を付ける' }).click();
	await expect(page.locator('.article-tag')).toHaveText(['読書']);
	await expect(own.getByRole('button')).toHaveText(['ゲーム日記']);
});

test('入力中は打ちかけに合う既存タグを出し、選んでも打ちかけはタグにしない', async ({ page }) => {
	await mockXrpc(page, tagBlogs);
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/e2e/blog-write');

	const tagInput = page.getByRole('textbox', { name: 'タグ' });
	await expect(page.getByRole('group', { name: 'あなたのタグ' })).toBeVisible();
	await tagInput.fill('日');
	const matching = page.getByRole('group', { name: '既存のタグ' });
	await expect(matching.getByRole('button')).toHaveText(['日常', '日記', 'ゲーム日記']);
	await expect(page.getByRole('group', { name: 'あなたのタグ' })).toHaveCount(0);

	await matching.getByRole('button', { name: 'タグ「日記」を付ける' }).click();
	await expect(page.locator('.article-tag')).toHaveText(['日記']);
	await expect(tagInput).toHaveValue('');

	// 候補に無い新しいタグも、今までどおり Enter で付けられる。
	await tagInput.fill('はじめてのタグ');
	await tagInput.press('Enter');
	await expect(page.locator('.article-tag')).toHaveText(['日記', 'はじめてのタグ']);
});

test('変換確定の Enter ではタグを付けない', async ({ page }) => {
	await mockXrpc(page, tagBlogs);
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/e2e/blog-write');

	const tagInput = page.getByRole('textbox', { name: 'タグ' });
	await tagInput.fill('にっき');
	await tagInput.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
	await expect(page.locator('.article-tag')).toHaveCount(0);
	await expect(tagInput).toHaveValue('にっき');
});

test('付けたタグの外すボタンは、小さな見た目の外側を押しても効く', async ({ page }) => {
	await mockXrpc(page, tagBlogs);
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.goto('/dev/e2e/blog-write');

	const tagInput = page.getByRole('textbox', { name: 'タグ' });
	await tagInput.fill('ひとつめ');
	await tagInput.press('Enter');
	const chip = page.locator('.article-tag');
	expect((await chip.boundingBox())!.height).toBeLessThanOrEqual(30);
	const remove = (await page
		.getByRole('button', { name: 'タグ「ひとつめ」を外す' })
		.boundingBox())!;
	await page.mouse.click(remove.x + remove.width + 8, remove.y + remove.height / 2);
	await expect(chip).toHaveCount(0);
});

/** 行の上下の端寄りと中央を押し、カーソルが押した行に入ることを確かめる。 */
async function expectClicksOnLines(page: Page, lines: string[]) {
	for (const text of lines)
		for (const ratio of [0.15, 0.5, 0.85]) {
			const box = (await page
				.locator('.blog-write .cm-line')
				.filter({ hasText: text })
				.boundingBox())!;
			await page.mouse.click(box.x + 20, box.y + box.height * ratio);
			await expect
				.poll(
					() =>
						page.evaluate(() => {
							const node = getSelection()?.anchorNode;
							const element = node instanceof Element ? node : node?.parentElement;
							return element?.closest('.cm-line')?.textContent;
						}),
					{ message: `${text} の高さ ${ratio} を押した位置` },
				)
				.toBe(text);
		}
}

async function mockLinkCards(page: Page, image?: string) {
	await page.route('**/xrpc/com.suibari.nagi.getLinkMetadata?**', (route) =>
		route.fulfill({
			json: {
				uri: new URL(route.request().url()).searchParams.get('uri'),
				title: 'リンク先の記事',
				description: 'リンク先の説明',
				image,
			},
		}),
	);
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
}

const tallImage =
	'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="800"><rect width="400" height="800" fill="teal"/></svg>';

for (const viewport of [
	{ width: 1280, height: 1400 },
	{ width: 390, height: 1400 },
])
	test(`リンクカードが並ぶ本文でも、押した行にカーソルが入る（幅${viewport.width}px）`, async ({
		page,
	}) => {
		await mockXrpc(page);
		await mockLinkCards(page);
		await page.setViewportSize(viewport);
		await page.goto('/dev/e2e/blog-write');
		await page
			.locator('.blog-write .cm-content')
			.fill(
				[1, 2, 3, 4].map((n) => `段落${n}\nhttps://example.com/${n}`).join('\n') +
					'\n後の行1\n後の行2\n後の行3\n後の行4',
			);
		const cards = page.locator('.composer-embed-card');
		await expect(cards).toHaveCount(4);
		await expect(cards.filter({ hasText: 'リンク先の説明' })).toHaveCount(4);
		await expectClicksOnLines(page, ['段落1', '段落4', '後の行1', '後の行3']);
	});

test('カードの画像が後から読み込まれて高さが伸びても、押した行にカーソルが入る', async ({
	page,
}) => {
	await mockXrpc(page);
	await mockLinkCards(page, 'https://example.com/image.png');
	await page.route('**/xrpc/com.suibari.nagi.getLinkThumbnail?**', (route) =>
		route.fulfill({ contentType: 'image/png', body: 'thumbnail' }),
	);
	let release = () => {};
	const gate = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/slow-preview.svg', async (route) => {
		await gate;
		await route.fulfill({ contentType: 'image/svg+xml', body: tallImage });
	});
	await page.addInitScript(() => {
		URL.createObjectURL = () => `${location.origin}/slow-preview.svg`;
	});
	// 本文が欄より短いと、カードが伸びても中身全体の高さは変わらない。
	await page.setViewportSize({ width: 1280, height: 1400 });
	await page.goto('/dev/e2e/blog-write');
	await page
		.locator('.blog-write .cm-content')
		.fill('段落1\nhttps://example.com/1\n後の行1\n後の行2\n後の行3');
	const card = page.locator('.composer-embed-card');
	await expect(card.locator('img')).toHaveCount(1);
	await expectClicksOnLines(page, ['後の行2']);
	const before = (await card.boundingBox())!.height;
	release();
	await expect.poll(async () => (await card.boundingBox())!.height).toBeGreaterThan(before + 50);
	await expectClicksOnLines(page, ['段落1', '後の行1', '後の行3']);
});

test('本文の画像でALT欄を開閉しても、入力は途切れず、押した行にカーソルが入る', async ({
	page,
}) => {
	await mockXrpc(page);
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.setViewportSize({ width: 1280, height: 1400 });
	await page.goto('/dev/e2e/blog-write');
	const content = page.locator('.blog-write .cm-content');
	await content.fill('段落1');
	await page
		.locator('.blog-write input[type="file"][accept*="image"]')
		.first()
		.setInputFiles('static/nagi_icon.png');
	const image = page.locator('.composer-embed-image');
	await expect(image).toBeVisible();
	await content.press('Control+End');
	await page.keyboard.type('\n後の行1\n後の行2\n後の行3');
	await expectClicksOnLines(page, ['後の行1', '後の行3']);

	await image.getByRole('button', { name: /ALT|代替|説明/ }).click();
	const alt = image.locator('.composer-embed-alt-editor input');
	await expect(alt).toBeFocused();
	await page.keyboard.type('黒い', { delay: 60 });
	await page.waitForTimeout(200);
	await page.keyboard.type('四角', { delay: 60 });
	await expect(alt).toBeFocused();
	await expect(alt).toHaveValue('黒い四角');
	await expectClicksOnLines(page, ['後の行1', '後の行3']);
	await expect(alt).toHaveValue('黒い四角');

	await image.getByRole('button', { name: '保存' }).click();
	await expect(alt).toBeHidden();
	await expect(image.locator('img')).toHaveAttribute('alt', '黒い四角');
	await expectClicksOnLines(page, ['後の行1', '後の行3']);
});
