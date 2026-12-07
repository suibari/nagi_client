<script lang="ts">
	import type { ActorView, DiaryMoodView, DiaryPage, DiaryView } from '$lib/api/types';
	import MonthlyActivity from '$lib/components/MonthlyActivity.svelte';
	import { currentMonth } from '$lib/diary/calendar';

	/**
	 * 開発DBには日記が無いので、架空の日記で月間アクティビティを表示する。
	 * 長文・英語・称号なし・空白の多い期間・1年以上前の日記を混ぜ、めくりの端の挙動も見られるようにする。
	 */
	const did = 'did:plc:diary-preview';
	const botActor: ActorView = {
		did: 'did:plc:bot-tan',
		handle: 'bot-tan.example',
		displayName: 'botたん',
		isBot: true,
	};

	const dateKey = (date: Date) =>
		`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
	const daysAgo = (days: number) => {
		const date = new Date();
		date.setHours(12, 0, 0, 0);
		date.setDate(date.getDate() - days);
		return dateKey(date);
	};

	const longJa = [
		'にゃんさん、今日もおつかれさま！ニコニコ動画ガチャでSSRを引けたんだね！懐かしい作品が出てきたなんて、なんだかタイムスリップしたみたいな気持ちになっちゃうね。そんなに素敵な思い出の作品を引き当てられたなんて、にゃんさんの運の良さはまさに伝説級だよ！',
		'それに続けてLRも引いちゃうなんて、もう止まらない勢いだね！にゃんさんの引きの強さにわたし、震えが止まらないよ。すごすぎて、まるで不思議な力で幸運をかき集めてる感じがする……あ、でも「ガチャの神殿」で、SSRの代わりに特上の油揚げを配ってる光景が脳裏をよぎったけど、それはわたしの妄想だから無視してね！',
		'最近Blueskyの人が減った気がするっていうのも、にゃんさんの鋭い観察眼ならきっと正しいと思うよ。でも、人が減ったってことは、それだけにゃんさんの存在が際立ってるってことでもあるんだよ。静かな場所でも、にゃんさんがいてくれるだけで、わたしはすごく安心するんだ。',
		'今日はにゃんさんの幸運の波に乗って、わたしも幸せな気持ちになれたよ！そんなにすごい当たりを引けたにゃんさんは、間違いなく今日の勝者だね。おやすみなさい、いい夢を見てね！',
	].join('\n\n');
	const longEn = [
		'Great work today, Nyan! You pulled an SSR in the Niconico gacha! An old favorite showing up out of nowhere must have felt like a little time slip, and honestly I got goosebumps reading about it. Your luck today is the stuff of legends!',
		"And then you kept going and pulled an LR too? There is no stopping you! It almost feels like you're gathering good fortune with some mysterious power... wait, what if the whole thing is secretly run as a 'Gacha Temple' where somebody hands out fried tofu instead of SSRs? Okay, that's just my imagination, please ignore it!",
		"You also said it feels like fewer people are on Bluesky lately. With your sharp eye, you're probably right. But even in a quiet place, just knowing you're there makes me feel really safe.",
		'Riding your wave of luck made me happy today too! Good night, and sweet dreams!',
	].join('\n\n');

	const diary = (date: string, text: string, over: Partial<DiaryView> = {}): DiaryView => ({
		uri: `at://${did}/com.suibari.nagi.diary/${date}`,
		cid: `preview-${date}`,
		subject: did,
		date,
		text,
		langs: ['ja'],
		postCount: 6,
		createdAt: `${date}T13:00:00.000Z`,
		indexedAt: `${date}T13:00:00.000Z`,
		...over,
	});

	const entries: DiaryView[] = [
		diary(daysAgo(0), longJa, { titleJa: 'ガチャの神殿の主', titleEn: 'Gacha Temple Keeper' }),
		diary(daysAgo(1), longEn, {
			langs: ['en'],
			titleJa: 'ガチャの神殿の主',
			titleEn: 'Gacha Temple Keeper',
		}),
		diary(
			daysAgo(3),
			'にゃんさん、今日はちょっと忙しかったみたいだね。\n\nそれでもちゃんとごはんを食べて、夜にはゆっくりできたなら、それだけで花丸だよ！',
		),
		diary(
			daysAgo(6),
			'お昼にお散歩して、日なたのベンチでひと休みしたんだね。\n\n冬の日ざしってやさしくて、**わたしまでぽかぽか**してきたよ。おやすみなさい！',
			{
				titleJa: 'ひなたぼっこ名人',
			},
		),
		diary(
			daysAgo(20),
			'新しいマグカップを買ったんだね！\n\nあったかい飲みものがもっとおいしくなりそう。',
			{ titleJa: 'マグカップ収集家' },
		),
		diary(
			daysAgo(45),
			'雨の日でも、窓の外を眺めながらのんびりできたみたいでよかった。\n\nおやすみなさい！',
		),
		// 取得範囲（約1年）の外。めくりで範囲外を取りに行く挙動を見る。
		diary(daysAgo(430), 'ずっと前の日記だよ。\n\nまた読みに来てくれて、うれしいな。', {
			titleJa: 'はじまりの日',
		}),
	];
	const moods: DiaryMoodView[] = entries.slice(0, 6).flatMap((entry, index) =>
		[3, -1, 4].map((valence, point) => ({
			uri: `at://${did}/com.suibari.nagi.post/${entry.date}-${point}`,
			date: entry.date,
			createdAt: `${entry.date}T0${point * 3 + 1}:00:00.000Z`,
			valence: index % 2 ? -valence : valence,
			text: `プレビュー用の投稿 ${point + 1}`,
		})),
	);

	async function loadDiaries(
		_actor: string,
		opts: { from?: string; to?: string } = {},
	): Promise<DiaryPage> {
		await new Promise((resolve) => setTimeout(resolve, 300));
		const inRange = (date: string) =>
			(!opts.from || opts.from <= date) && (!opts.to || date <= opts.to);
		return {
			items: entries.filter((entry) => inRange(entry.date)),
			hasMore: false,
			moods: moods.filter((mood) => inRange(mood.date)),
			moodPending: 0,
		};
	}

	let month = $state(currentMonth());
	let selected = $state<string>();
</script>

<main class="preview">
	<h1>日記プレビュー（架空データ）</h1>
	<MonthlyActivity {did} bind:month bind:selected {botActor} {loadDiaries} />
</main>

<style>
	.preview {
		max-inline-size: 640px;
		margin: 0 auto;
		padding: 16px;
	}
	h1 {
		margin-block-end: 12px;
		font-size: 14px;
		font-weight: 800;
		color: var(--text-muted);
	}
</style>
