#!/usr/bin/env node
// @ts-nocheck -- このリポジトリには Node の型が無い。
/**
 * お知らせが、オーナーの承認した中身のままかを確かめる（UI-22）。運用は docs/announcements.md。
 *
 *   node scripts/announcement-approval.mjs               記録と中身の一致（ビルドの前に必ず通る）
 *   node scripts/announcement-approval.mjs --base <ref>  お知らせの変更が専用のPRに分かれているかも確かめる
 *
 * 記録を書き換えるオプションは作らない。通すためだけに記録を更新できると、承認が形だけになる。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ANNOUNCEMENTS = 'src/lib/announcements/announcements.json';
const APPROVALS = 'src/lib/announcements/approvals.json';

/** @param {unknown} value @returns {unknown} */
const sorted = (value) => {
	if (Array.isArray(value)) return value.map(sorted);
	if (!value || typeof value !== 'object') return value;
	return Object.fromEntries(
		Object.entries(value)
			.sort(([a], [b]) => (a < b ? -1 : 1))
			.map(([key, inner]) => [key, sorted(inner)]),
	);
};

/**
 * 利用者に見える中身すべてのハッシュ。リアクション対象の参照（subject）だけは文面でないので除く。
 * @param {Record<string, any>} item
 */
export function contentHash(item) {
	const { subject: _subject, ...content } = item;
	return `sha256:${createHash('sha256')
		.update(JSON.stringify(sorted(content)))
		.digest('hex')}`;
}

/**
 * @param {Record<string, any>[]} items
 * @param {Record<string, any>[]} approvals
 * @returns {string[]} 問題の一覧。空なら承認どおり。
 */
export function approvalProblems(items, approvals) {
	const problems = [];
	for (const item of items) {
		const found = approvals.filter(({ id }) => id === item.id);
		if (found.length !== 1) {
			problems.push(
				`${item.id}: オーナーの承認の記録が${found.length ? '重複しています' : 'ありません'}`,
			);
			continue;
		}
		const [{ approvedAt, basis, content }] = found;
		if (!/^\d{4}-\d{2}-\d{2}$/.test(approvedAt ?? ''))
			problems.push(`${item.id}: 承認日が不正です`);
		if (!basis?.trim()) problems.push(`${item.id}: 何をもって承認されたか（basis）がありません`);
		if (content !== contentHash(item))
			problems.push(`${item.id}: 承認された中身と違います（いまの中身は ${contentHash(item)}）`);
	}
	for (const { id } of approvals)
		if (!items.some((item) => item.id === id))
			problems.push(
				`${id}: 承認の記録だけがあり、お知らせがありません（消さずに withdrawn にします）`,
			);
	return problems;
}

/**
 * お知らせか承認の記録の中身が変わるPRは、その2ファイルだけを変える。
 * @param {{ before: unknown[]; after: unknown[]; files: string[] }} change
 * @returns {string[]} 混ざっているファイル
 */
export function mixedFiles({ before, after, files }) {
	if (JSON.stringify(sorted(before)) === JSON.stringify(sorted(after))) return [];
	return files.filter((file) => file !== ANNOUNCEMENTS && file !== APPROVALS);
}

/** @param {string[]} args */
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });

/** @param {string} ref */
function contentAt(ref) {
	/** @param {string} path @param {string} key */
	const read = (path, key) =>
		git('ls-tree', '--name-only', ref, '--', path).trim()
			? JSON.parse(git('show', `${ref}:${path}`))[key]
			: [];
	return [read(ANNOUNCEMENTS, 'announcements'), read(APPROVALS, 'approvals')];
}

function main() {
	const [flag, ref, ...rest] = process.argv.slice(2);
	if (rest.length || (flag !== undefined && (flag !== '--base' || !ref)))
		throw new Error('usage: node scripts/announcement-approval.mjs [--base <ref>]');
	/** @param {string} path */
	const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
	const { announcements } = read(ANNOUNCEMENTS);
	const { approvals } = read(APPROVALS);

	const problems = approvalProblems(announcements, approvals);
	if (ref) {
		const base = git('merge-base', ref, 'HEAD').trim();
		const mixed = mixedFiles({
			before: contentAt(base),
			after: [announcements, approvals],
			files: git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD')
				.split('\0')
				.filter(Boolean),
		});
		if (mixed.length)
			problems.push(
				`お知らせの変更に、ほかの変更が混ざっています。お知らせだけのPRに分けてください（${mixed.slice(0, 5).join('、')}${mixed.length > 5 ? ' など' : ''}）`,
			);
	}
	if (!problems.length) return console.log('お知らせは、オーナーの承認の記録と一致しています。');
	console.error(`お知らせの承認を確かめられません。\n- ${problems.join('\n- ')}`);
	console.error(
		'\nお知らせの追加・変更には、文面を読んだうえでのオーナーの明示的な承認と、専用のPRが要ります。\n' +
			'承認が無ければ、お知らせの変更を取り除いてください。記録だけを書き換えて通してはいけません。\n' +
			'手順: docs/announcements.md',
	);
	process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
