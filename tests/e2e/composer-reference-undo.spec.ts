import { expect, test, type Page } from '@playwright/test';

const did = 'did:plc:playwright-post-editor';
const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';
const actor = { did: 'did:plc:alice', handle: 'alice.test', displayName: 'アリス' };
const star = {
	uri: 'at://did:plc:emoji/blue.moji.collection.item/star',
	cid,
	did: 'did:plc:emoji',
	name: ':star:',
	url: '/favicon.ico',
	mediaType: 'image/png',
	formats: { $type: 'blue.moji.collection.item#formats_v0', png_128: cid },
};

const mentionFeature = { $type: 'app.bsky.richtext.facet#mention', did: actor.did };
const emojiFeatures = [
	{ $type: 'blue.moji.richtext.facet', did: star.did, name: star.name, formats: star.formats },
	{
		$type: 'com.suibari.nagi.richtext#bluemoji',
		ref: { uri: star.uri, cid },
		did: star.did,
		name: star.name,
		mediaType: star.mediaType,
	},
];
const TEXT = '@alice.test :star:';
/** 消さずに投稿したときと同じfacet。 */
const FACETS = [
	{ index: { byteStart: 0, byteEnd: 11 }, features: [mentionFeature] },
	{ index: { byteStart: 12, byteEnd: 18 }, features: emojiFeatures },
];

const draft = {
	id: 'saved-draft',
	text: '下書きの @alice.test と :star: です',
	mentions: [{ start: 5, end: 16, did: actor.did, handle: actor.handle }],
	emojis: [{ start: 19, end: 25, uri: star.uri }],
	linkCards: [],
	dismissedUrls: [],
	createdAt: '2026-12-15T00:00:00.000Z',
	updatedAt: '2026-12-15T00:00:00.000Z',
};

async function mock(page: Page) {
	const saved: { text: string; facets?: unknown }[] = [];
	const drafts: { text: string; mentions: unknown; emojis: unknown }[] = [];
	await page.route('**/xrpc/**', async (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('.').pop();
		const uri = `at://${did}/com.suibari.nagi.post/playwright`;
		if (method === 'searchActors') return route.fulfill({ json: { actors: [actor] } });
		if (method === 'searchEmojis') return route.fulfill({ json: { emojis: [star], unicode: [] } });
		if (method === 'getEmoji') return route.fulfill({ json: { emoji: star } });
		if (method === 'getRecord')
			return route.fulfill({
				json: {
					uri,
					cid,
					value: {
						$type: 'com.suibari.nagi.post',
						text: '変更前',
						facets: [],
						langs: ['ja'],
						createdAt: '2026-09-13T00:00:00.000Z',
						linkCards: [{ uri: 'https://old.example/article', title: '変更前のリンクカード' }],
					},
				},
			});
		if (method === 'putRecord') {
			saved.push(route.request().postDataJSON().record);
			return route.fulfill({ json: { uri, cid } });
		}
		if (method === 'ensureRecord') return route.fulfill({ json: { uri, cid, indexed: true } });
		if (method === 'getDrafts')
			return route.fulfill({ json: { drafts: [{ ...draft, linkCardCount: 0 }], limit: 30 } });
		if (method === 'getDraft') return route.fulfill({ json: draft });
		if (method === 'putDraft') {
			const input = route.request().postDataJSON();
			drafts.push(input.content);
			return route.fulfill({ json: { ...draft, ...input.content, id: input.id } });
		}
		return route.fulfill({ json: { items: [], folders: [], uris: [], records: [], drafts: [] } });
	});
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	return { saved, drafts };
}

async function insertReferences(page: Page) {
	await page.goto('/dev/e2e/post-edit');
	const fixture = page.getByTestId('post-edit-fixture');
	await fixture.getByRole('button', { name: 'その他の投稿操作' }).click();
	await fixture.getByRole('menuitem', { name: '編集' }).click();
	const input = fixture.locator('.inline-edit').locator('.cm-content, textarea.composer-input');
	await input.fill('');
	await input.pressSequentially('@ali');
	await page.locator('.mention-suggestions-portal').getByText('アリス').click();
	// 候補を選んだ後、入力欄へフォーカスが戻るのを待つ。
	await expect(input).toBeFocused();
	await input.pressSequentially(':sta');
	await page.locator('.mention-suggestions-portal').getByRole('option', { name: /star/ }).click();
	await expect(input).toBeFocused();
	// 入力欄は500ms以内の続いた編集を1回の取り消しにまとめるので、入力と削除を分ける。
	await page.waitForTimeout(600);
	return input;
}

async function submit(page: Page) {
	await page.locator('.inline-edit').getByRole('button', { name: '投稿する' }).click();
	await expect(page.locator('.inline-edit')).toHaveCount(0);
}

for (const [kind, userAgent] of [
	['通常の入力欄', undefined],
	['Android用の入力欄', 'Mozilla/5.0 (Linux; Android 16; SM-S931) Chrome/143.0.0.0 Mobile'],
] as const)
	test.describe(kind, () => {
		test.use(userAgent ? { userAgent } : {});

		for (const [name, remove] of [
			['まとめて', ['Control+a', 'Delete']],
			['1文字ずつ', Array<string>(TEXT.length).fill('Backspace')],
		] as const)
			test(`メンションとカスタム絵文字を${name}消して元に戻しても、投稿のfacetは変わらない`, async ({
				page,
			}) => {
				const { saved } = await mock(page);
				const input = await insertReferences(page);
				const content = () =>
					input.evaluate((node) =>
						node instanceof HTMLTextAreaElement ? node.value : node.textContent,
					);
				await expect.poll(content).toBe(TEXT);
				for (const key of remove) await page.keyboard.press(key);
				await expect.poll(content).not.toContain('@');
				await page.keyboard.press('Control+z');
				for (let count = 0; count < 20 && (await content()) !== TEXT; count++)
					await page.keyboard.press('Control+z');
				await expect.poll(content).toBe(TEXT);
				await submit(page);
				await expect.poll(() => saved.length).toBe(1);
				expect(saved[0]).toMatchObject({ text: TEXT, facets: FACETS });
			});

		test('元に戻した後にやり直して消すと、参照も残らない', async ({ page }) => {
			const { saved } = await mock(page);
			await insertReferences(page);
			await page.keyboard.press('Control+a');
			await page.keyboard.press('Delete');
			await page.keyboard.press('Control+z');
			await page.keyboard.press('Control+Shift+Z');
			await page.keyboard.type('文字だけ');
			await submit(page);
			await expect.poll(() => saved.length).toBe(1);
			expect(saved[0].text).toBe('文字だけ');
			expect(saved[0].facets ?? []).toEqual([]);
		});
	});

test('保存済みの下書きを開き、消して元に戻しても、本文と参照の形は変わらない', async ({ page }) => {
	const { drafts } = await mock(page);
	await page.goto('/dev/e2e/blog-write');
	await page.getByRole('button', { name: '下書き一覧', exact: true }).click();
	await page
		.locator('.draft-item')
		.filter({ hasText: '下書きの @alice.test' })
		.getByRole('button', { name: '復元', exact: true })
		.click();
	const input = page.locator('.blog-write .cm-content');
	await expect(input).toContainText(draft.text);
	await expect(input.locator('.md-link')).toHaveText('@alice.test');
	await expect(input.locator('.md-emoji')).toHaveText(':star:');

	await input.press('Control+a');
	await page.keyboard.press('Delete');
	await expect(input).not.toContainText('@alice.test');
	await page.keyboard.press('Control+z');
	await expect(input.locator('.md-link')).toHaveText('@alice.test');
	await expect(input.locator('.md-emoji')).toHaveText(':star:');

	await page.keyboard.press('Control+End');
	await page.keyboard.type('追記');
	await expect.poll(() => drafts.at(-1)?.text).toBe(`${draft.text}追記`);
	expect(drafts.at(-1)).toMatchObject({ mentions: draft.mentions, emojis: draft.emojis });
});
