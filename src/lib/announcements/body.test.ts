import { describe, expect, it } from 'vitest';
import { announcementBlocks } from './body';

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
		const blocks = announcementBlocks(source);
		expect(blocks.map(({ type }) => type)).toEqual(['p', 'ul', 'ol', 'rule', 'p']);
		const runs = blocks[0].type === 'p' ? blocks[0].runs : [];
		expect(runs[0]).toMatchObject({ text: '大事な', marks: ['bold'] });
		expect(runs.filter(({ href }) => href)).toMatchObject([
			{ text: '設定', href: '/settings/crosspost', external: false },
			{ text: '説明', href: 'https://example.com/a', external: true },
		]);
	});

	it('箇条書きの中の太字と、番号の始まりを読む', () => {
		const [, ul, ol] = announcementBlocks(source);
		expect(ul.type === 'ul' && ul.items[1][0]).toMatchObject({ text: '初回', marks: ['bold'] });
		expect(ol.type === 'ol' && ol.start).toBe(1);
	});

	it('危ないリンクは、リンクにしない', () => {
		for (const text of ['[a](javascript:alert(1))', '[a](//example.com)', '[a](/\\example.com)'])
			for (const block of announcementBlocks(text))
				expect(
					block.type === 'p' && block.runs.every(({ href }) => !href?.includes('script')),
				).toBe(true);
	});
});
