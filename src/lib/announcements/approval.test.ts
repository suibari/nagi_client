import { describe, expect, it } from 'vitest';
import {
	approvalProblems,
	contentHash,
	mixedFiles,
} from '../../../scripts/announcement-approval.mjs';
import approvals from './approvals.json';
import data from './announcements.json';

const item = {
	id: 'a',
	importance: 'normal',
	publishedAt: '2026-12-10T00:00:00+09:00',
	expiresAt: '2026-12-20T00:00:00+09:00',
	title: { ja: '題', en: 'Title' },
	body: { ja: '一行目。\n二行目。', en: 'Body' },
	links: [{ label: { ja: '開く', en: 'Open' }, href: 'https://example.com/a' }],
};
const approval = (over = {}) => ({
	id: 'a',
	approvedAt: '2026-12-10',
	basis: 'オーナーがチャットで全文を読んでOK',
	content: contentHash(item),
	...over,
});

describe('お知らせの承認（UI-22）', () => {
	it('同梱のお知らせは、オーナーの承認した中身のまま', () => {
		expect(approvalProblems(data.announcements, approvals.approvals)).toEqual([]);
	});

	it('承認の無いお知らせを通さない', () => {
		expect(approvalProblems([item], [])).toHaveLength(1);
		expect(approvalProblems([item], [approval(), approval()])).toHaveLength(1);
		expect(approvalProblems([item], [approval({ basis: ' ' })])).toHaveLength(1);
		expect(approvalProblems([], [approval()])).toHaveLength(1);
	});

	it.each([
		['本文', { body: { ...item.body, ja: '一行目。' } }],
		['英文', { title: { ...item.title, en: 'Other' } }],
		['重要度', { importance: 'important' }],
		['期限', { expiresAt: '2027-01-20T00:00:00+09:00' }],
		['リンク', { links: [] }],
		['取り下げ', { withdrawn: true }],
		['知らない項目', { extra: 1 }],
	])('承認の後に%sを変えると通さない', (_name, change) => {
		expect(approvalProblems([{ ...item, ...change }], [approval()])).toHaveLength(1);
	});

	it('項目の並びと、リアクション対象の参照は中身に数えない', () => {
		const reordered = Object.fromEntries(Object.entries(item).reverse());
		const withSubject = { ...reordered, subject: { uri: 'at://x', cid: 'y' } };
		expect(approvalProblems([withSubject], [approval()])).toEqual([]);
	});

	it('お知らせの変更に、ほかのファイルの変更を混ぜない', () => {
		const own = [
			'src/lib/announcements/announcements.json',
			'src/lib/announcements/approvals.json',
		];
		const changed = { before: [[], []], after: [[item], [approval()]] };
		expect(mixedFiles({ ...changed, files: own })).toEqual([]);
		expect(mixedFiles({ ...changed, files: [...own, 'src/routes/+page.svelte'] })).toEqual([
			'src/routes/+page.svelte',
		]);
		// お知らせが変わらない機能のPRは止めない。
		expect(
			mixedFiles({ before: [[item]], after: [[item]], files: ['src/routes/+page.svelte'] }),
		).toEqual([]);
	});
});
