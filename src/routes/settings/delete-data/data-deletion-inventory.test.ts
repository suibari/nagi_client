import { describe, expect, it, vi } from 'vitest';
import inventory from '../../../../openspec/specs/preferences-profile/data-deletion.md?raw';
import page from './+page.svelte?raw';
import { NAGI_ACCOUNT_DATA_COLLECTIONS } from '$lib/atproto/records';
import { BLUEMOJI_ITEM, NAGI_BLUEMOJI } from '$lib/atproto/bluemoji';
import { DOCUMENT, PUBLICATION } from '$lib/standardsite/types';
import { PRIVATE_COLLECTIONS } from '$lib/private-space/records';

// records.ts が読み込む OAuth まわりはこのテストでは使わない。
vi.mock('$lib/oauth/session.svelte', async () => {
	const { writable } = await import('svelte/store');
	return { session: writable(undefined) };
});

/**
 * PROFILE-09：削除対象の一覧（data-deletion.md）と実装を突き合わせる。
 * ここが落ちたら、一覧と削除の実装の両方を同じ変更で直す。
 */

const sections = new Map(
	inventory
		.split(/\n(?=## )/)
		.map((block) => [block.match(/^## (\d+)\./)?.[1], block] as const)
		.filter((entry): entry is [string, string] => Boolean(entry[0])),
);

function section(number: string) {
	const block = sections.get(number);
	if (!block) throw new Error(`data-deletion.md has no section ${number}`);
	return block;
}

/** 表の1列目のバッククォートの中身。見出し行と区切り行は除く。 */
function firstColumn(block: string) {
	return block
		.split('\n')
		.map((line) => line.match(/^\|\s*`([^`]+)`\s*\|/)?.[1])
		.filter((value): value is string => Boolean(value));
}

/** 「- 処理: `name`」の関数名。 */
function handlers(block: string) {
	return [...block.matchAll(/^- 処理: `([^`]+)`/gm)].map((match) => match[1]);
}

const sorted = (values: Iterable<string>) => [...values].sort();

const sources = import.meta.glob<string>(
	['/src/**/*.ts', '/src/**/*.svelte', '!/src/**/*.test.ts'],
	{ query: '?raw', import: 'default', eager: true },
);

/** XRPC のメソッド名の先頭の動詞。レコードの種類（名詞）と見分けるためだけに使う。 */
const METHOD_VERB =
	/^(get|list|search|create|put|set|delete|update|register|refresh|mark|take|tie|draw|donate|generate|translate|resolve|report|request|reset|ensure|suggest|begin|complete|abort|export|sync|ack)(?:[A-Z]|$)/;

describe('data deletion inventory (PROFILE-09)', () => {
	it('lists exactly the public repo collections that deleteAllNagiRecords removes', () => {
		expect(sorted(firstColumn(section('1')))).toEqual(
			sorted([
				...NAGI_ACCOUNT_DATA_COLLECTIONS,
				NAGI_BLUEMOJI,
				BLUEMOJI_ITEM,
				PUBLICATION,
				DOCUMENT,
			]),
		);
	});

	it('lists exactly the private space collections the client knows', () => {
		expect(sorted(firstColumn(section('2')))).toEqual(sorted(PRIVATE_COLLECTIONS));
	});

	it('lists every Nagi record type that appears in the source', () => {
		const listed = new Set([
			...firstColumn(section('1')),
			...firstColumn(section('2')),
			...firstColumn(section('5')),
		]);
		const found = new Map<string, string>();
		for (const [path, text] of Object.entries(sources)) {
			for (const [, nsid] of text.matchAll(/['"`](com\.suibari\.[a-z]+(?:\.[A-Za-z]+)+)['"`]/g)) {
				const name = nsid.slice(nsid.lastIndexOf('.') + 1);
				if (METHOD_VERB.test(name)) continue;
				if (!found.has(nsid)) found.set(nsid, path);
			}
		}
		const missing = [...found].filter(([nsid]) => !listed.has(nsid));
		expect(missing, 'add these to data-deletion.md (deleted or not, with a reason)').toEqual([]);
	});

	it('runs every deletion step and device cleanup from the delete page', () => {
		const steps = [
			'planPrivateSpaceDeletion',
			...handlers(section('1')),
			...handlers(section('2')),
			...handlers(section('3')),
		];
		expect(steps).toContain('deleteAllPrivateSpaceRecords');
		for (const step of steps) expect(page, step).toMatch(new RegExp(`\\b${step}\\(`));

		const device = firstColumn(section('4'));
		expect(device.length).toBeGreaterThan(0);
		for (const item of device) {
			const pattern = item.includes(':')
				? new RegExp(`['"]${item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`)
				: new RegExp(`\\b${item.replace('.', '\\.')}\\(`);
			expect(page, item).toMatch(pattern);
		}
	});

	it('deletes the private space before the public repo and AppView', () => {
		const order = [
			'planPrivateSpaceDeletion(',
			'prepareDeleteAccountData(',
			'deleteAllPrivateSpaceRecords(',
			'deleteAllNagiRecords(',
			'deleteAccountData(',
		].map((call) => page.indexOf(`await ${call}`));
		expect(order.every((index) => index >= 0)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
	});
});
