import { expect, test, type Page } from '@playwright/test';

const did = 'did:plc:playwright-blog-writer';

async function open(page: Page, text: string, width = 1280) {
	const saved: Record<string, unknown>[] = [];
	await page.route('**/xrpc/**', async (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop();
		const uri = `at://${did}/site.standard.document/playwright`;
		const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';
		if (method === 'com.suibari.nagi.getLinkMetadata')
			return route.fulfill({
				json: { uri: url.searchParams.get('uri'), title: 'リンク先', description: '説明' },
			});
		if (method === 'com.atproto.repo.getRecord')
			return route.fulfill({
				json: {
					uri,
					cid,
					value: {
						$type: 'site.standard.document',
						site: `at://${did}/site.standard.publication/self`,
						path: '/playwright',
						title: 'タイトル',
						publishedAt: '2026-09-13T00:00:00.000Z',
						nagi: {
							$type: 'com.suibari.nagi.post',
							text,
							createdAt: '2026-09-13T00:00:00.000Z',
						},
					},
				},
			});
		if (method === 'com.atproto.repo.putRecord') {
			saved.push(route.request().postDataJSON() as Record<string, unknown>);
			return route.fulfill({ json: { uri, cid } });
		}
		if (method === 'com.suibari.nagi.ensureRecord')
			return route.fulfill({ json: { uri, cid, indexed: true } });
		return route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [], records: [] } });
	});
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.setViewportSize({ width, height: 900 });
	return saved;
}

async function write(page: Page, text: string, width?: number) {
	await open(page, text, width);
	await page.goto('/dev/e2e/blog-write');
	await editor(page).fill(text);
	const cards = text.split('\n').filter((line) => line.startsWith('https://')).length;
	await expect(page.locator('.composer-embed-card').filter({ hasText: '説明' })).toHaveCount(cards);
}

const editor = (page: Page) => page.locator('.blog-write .cm-content');
const line = (page: Page, text: string) =>
	page.locator('.blog-write .cm-line').filter({ hasText: text });
/** 見えている行の文字。隠した記号は含まず、箇条書きの記号は「•」になる。 */
const lines = (page: Page) => page.locator('.blog-write .cm-line').allTextContents();

const everything =
	'# 大見出し\n本文1\n## 中見出し\n長い段落です。' +
	'文章が折り返すまで続きます。'.repeat(6) +
	'\n- 箇条1\n- 箇条2\nhttps://example.com/1\nhttps://example.com/2\n- 箇条3\n> 引用1\n> 引用2\n1. 番号1\n2. 番号2\n\n```\n- コード1\n> コード2\n```\n- - -\nhttps://example.com/3\n最後の行';

for (const width of [1280, 390])
	test(`どの種類の行でも、押した行にカーソルが入る（幅${width}px）`, async ({ page }) => {
		test.setTimeout(60_000);
		await write(page, everything, width);
		const rows = page.locator('.blog-write .cm-line');
		for (let index = 0; index < (await rows.count()); index++) {
			const row = rows.nth(index);
			// 画面上部の固定ヘッダーに隠れないよう、中央へ出してから押す。
			await row.evaluate((node) => node.scrollIntoView({ block: 'center' }));
			const text = await row.textContent();
			// 左端は隠した記号や「•」の上、残りは本文の上端寄りと下端寄り。
			for (const [x, ratio] of [
				[40, 0.5],
				[2, 0.5],
				[40, 0.1],
				[40, 0.9],
			]) {
				const box = (await row.boundingBox())!;
				await page.mouse.click(box.x + x, box.y + box.height * ratio);
				const clicked = await page.evaluate(() => {
					const node = getSelection()!.anchorNode!;
					const element = node instanceof Element ? node : node.parentElement!;
					const all = [...document.querySelectorAll('.blog-write .cm-line')];
					return all.indexOf(element.closest('.cm-line')!);
				});
				expect(clicked, `${text} の x=${x}, 高さ ${ratio}`).toBe(index);
				// 連続クリックが行の選択にならないよう、ダブルクリックの間隔を空ける。
				await page.waitForTimeout(350);
			}
		}
	});

test('行頭で Home を繰り返しても前の行へ飛ばず、← では前の行の末尾へ出る', async ({ page }) => {
	await write(page, '前\n- 箇条\n> 引用');
	await line(page, '引用').click();
	for (let count = 0; count < 3; count++) await page.keyboard.press('Home');
	await page.keyboard.type('A');
	await expect.poll(() => lines(page)).toEqual(['前', '•箇条', 'A引用']);
	await page.keyboard.press('Home');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.type('B');
	await expect.poll(() => lines(page)).toEqual(['前', '•箇条B', 'A引用']);
	await page.keyboard.press('Home');
	await page.keyboard.press('Control+ArrowLeft');
	await page.keyboard.type('C');
	await expect.poll(() => lines(page)).toEqual(['前C', '•箇条B', 'A引用']);
});

test('箇条書きから始まる本文も、全選択して消せば空になり、元に戻せる', async ({ page }) => {
	await write(page, '- 一\n- 二');
	await editor(page).press('Control+a');
	await page.keyboard.press('Delete');
	await expect(page.locator('.blog-write .md-bullet')).toHaveCount(0);
	await expect.poll(() => lines(page)).toHaveLength(1);
	await page.keyboard.press('Control+z');
	await expect.poll(() => lines(page)).toEqual(['•一', '•二']);
});

test('次の行の頭まで選んで消しても、次の行の箇条書きは残る', async ({ page }) => {
	await write(page, '前\n消す行\n- 箇条');
	await line(page, '消す行').click();
	await page.keyboard.press('Home');
	await page.keyboard.press('Shift+ArrowDown');
	await page.keyboard.press('Delete');
	await expect.poll(() => lines(page)).toEqual(['前', '•箇条']);
});

test('Shift+Home で選んで書き直しても箇条書きのまま残り、Backspace で普通の行に戻る', async ({
	page,
}) => {
	await write(page, '前\n- 箇条');
	await line(page, '箇条').click();
	await page.keyboard.press('End');
	await page.keyboard.press('Shift+Home');
	await page.keyboard.press('Shift+Home');
	await page.keyboard.type('新');
	await expect.poll(() => lines(page)).toEqual(['前', '•新']);
	await page.keyboard.press('Home');
	await page.keyboard.press('Backspace');
	await expect.poll(() => lines(page)).toEqual(['前', '新']);
});

test('コードと水平線では、見えている記号の手前に書け、Enter で箇条書きを続けない', async ({
	page,
}) => {
	await write(page, '```\n- コード\n```\n- - -\n後');
	await line(page, '- コード').click();
	await page.keyboard.press('Home');
	await page.keyboard.type('X');
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await expect.poll(() => lines(page)).toEqual(['```', 'X- コード', '', '```', '- - -', '後']);
	await page.keyboard.press('Backspace');
	await line(page, 'X- コード').click();
	await page.keyboard.press('Home');
	await page.keyboard.press('Delete');
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await line(page, '- - -').click();
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await expect.poll(() => lines(page)).toEqual(['```', '- コード', '', '```', '- - -', '', '後']);
});

test('投稿済みの記事を開いて、カーソルを動かしてから保存しても、本文の文字は変わらない', async ({
	page,
}) => {
	const text =
		'# タイトル\n\n*  星の箇条\n-\t タブの箇条\n>詰めた引用\n>  空けた引用\n3) 途中の番号\n\n\n~~~js\n- code  \n~~~\n* * *\n**太字** \\*そのまま\\* https://example.com/a\n行末の空白  \nhttps://example.com/card\n- 最後';
	const saved = await open(page, text);
	await page.goto(`/dev/e2e/blog-write?edit&text=${encodeURIComponent(text)}`);
	await expect(editor(page)).toContainText('星の箇条');
	await editor(page).press('Control+Home');
	for (let count = 0; count < 25; count++) {
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Home');
	}
	await editor(page).press('Control+a');
	await line(page, '詰めた引用').click();
	// タグだけを変えて保存し、本文がそのまま送られることを見る。
	const tag = page.getByRole('textbox', { name: 'タグ' });
	await tag.fill('確認');
	await tag.press('Enter');
	await page.locator('.blog-write .composer-foot').getByRole('button', { name: '保存' }).click();
	await expect.poll(() => saved.length).toBeGreaterThan(0);
	const put = saved.find((body) => body.collection === 'site.standard.document') as {
		record: { nagi: { text: string } };
	};
	expect(put.record.nagi.text).toBe(text);
});
