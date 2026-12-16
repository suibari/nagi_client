import { describe, expect, it } from 'vitest';
import { announcementBlocks, announcementBodyProblems, plainAnnouncementBody } from './body';

const source = `**大事な**お知らせです。
[設定](/settings/crosspost)か[説明](https://example.com/a)をご覧ください。

- 見られる相手が気になる
- **初回**が怖い

1. 設定を開く
2. 更新する

---

おわり`;

describe('お知らせの本文（UI-23）', () => {
	it('太字・リンク・箇条書き・番号付きリスト・段落・罫線を読む', () => {
		expect(announcementBodyProblems(source)).toEqual([]);
		const blocks = announcementBlocks(source);
		expect(blocks.map(({ type }) => type)).toEqual(['p', 'ul', 'ol', 'rule', 'p']);
		const runs = blocks[0].type === 'p' ? blocks[0].runs : [];
		expect(runs[0]).toMatchObject({ text: '大事な', marks: ['bold'] });
		expect(runs.filter(({ href }) => href)).toMatchObject([
			{ text: '設定', href: '/settings/crosspost', external: false },
			{ text: '説明', href: 'https://example.com/a', external: true },
		]);
	});

	it('Push の文面では記号を外し、並びと改行を残す', () => {
		expect(plainAnnouncementBody(source)).toBe(
			`大事なお知らせです。
設定か説明をご覧ください。

・見られる相手が気になる
・初回が怖い

1. 設定を開く
2. 更新する

おわり`,
		);
		expect(plainAnnouncementBody('一行目。\n二行目（例：a、b）。')).toBe(
			'一行目。\n二行目（例：a、b）。',
		);
	});

	it.each([
		['# 見出し', '見出し'],
		['> 引用', '引用'],
		['```\ncode\n```', 'コード'],
		['![絵](https://example.com/a.png)', '画像やカード'],
		['文中の ![絵](https://example.com/a.png) です', '画像やカード'],
		['*斜体*', '太字以外の装飾'],
		['~~消す~~', '太字以外の装飾'],
		['`code`', '太字以外の装飾'],
		['**閉じ忘れ', '閉じていない記号'],
		['[危ない](javascript:alert(1))', 'リンクにならない書き方'],
		['[外](//example.com)', 'リンクにならない書き方'],
		['[古い](http://example.com)', 'https 以外のリンク'],
		['- 親\n  - 子', '入れ子の箇条書き'],
		['| a | b |', '表'],
		['ありがとう :neko:', 'カスタム絵文字'],
		['<b>太字</b>', 'HTML'],
		['#タグ', 'ハッシュタグ'],
	])('%s は使えない', (text, problem) => {
		expect(announcementBodyProblems(text)).toContain(problem);
	});

	it('ふつうの文章を、使えない書き方と取り違えない', () => {
		const text = '受付は10:30〜18:00です（例：A・B）。5 * 3 = 15、C# も_名前_付きも。 #1 です。';
		expect(announcementBodyProblems(text.replace('_名前_', '名前'))).toEqual([]);
	});
});
