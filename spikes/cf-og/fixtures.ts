// 本番にいまデータが無い種類だけの固定データ（2026-12-24時点：ふりかえり2026は未生成、おみくじ2027は期間前）。
const actor = {
	did: 'did:plc:uixgxpiqf4i63p6rgpu7ytmx',
	handle: 'suibari.com',
	displayName: 'すいばり',
};
export const FIXTURES: Record<string, unknown> = {
	'com.suibari.nagi.getWrapped': {
		year: 2026,
		status: 'ready',
		actor,
		buzzwords: [
			{ term: 'ゆるやか', comment: '穏やかな言葉が多い一年でした' },
			{ term: 'ゲーム', comment: '作ることと遊ぶことが続きました' },
			{ term: '散歩', comment: '外の空気を何度も書いていました' },
		],
		emojis: [
			{ emoji: '🌊', weight: 5 },
			{ emoji: '🍵', weight: 4 },
			{ emoji: '🎮', weight: 3 },
			{ emoji: '🌙', weight: 2 },
			{ emoji: '✨', weight: 2 },
		],
	},
	'com.suibari.nagi.getOmikuji': {
		year: 2027,
		title: '大吉',
		items: [
			{
				key: 'luck',
				labelJa: '運勢',
				labelEn: 'Luck',
				commentJa: 'のんびり進めば良し',
				commentEn: 'Go slowly',
			},
			{
				key: 'work',
				labelJa: '仕事',
				labelEn: 'Work',
				commentJa: '小さく試すと吉',
				commentEn: 'Try small',
			},
			{
				key: 'health',
				labelJa: '健康',
				labelEn: 'Health',
				commentJa: 'よく眠ること',
				commentEn: 'Sleep well',
			},
		],
		actor,
	},
};
