<script lang="ts">
	import type {
		AdventCalendarView,
		AdventCardView,
		AdventOrnamentView,
		AdventPresentMessage,
		AdventPresentView,
	} from '$lib/api/types';
	import {
		ADVENT_CARD_DAYS,
		ADVENT_ORNAMENT_SOCKETS,
		adventSlots,
		treeHalfWidth,
	} from '$lib/advent/advent';
	import AdventCalendar from '$lib/components/AdventCalendar.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';

	/**
	 * アドカレ（ツリー・カード・手紙の開封演出）を AppView なしで確かめるページ。
	 * 開いた日数を変えるとツリーの埋まり方を、「自分のカード」を押すと手紙の演出を見られる。
	 * アバターは Nagi のアイコンを借りる（一部はアバターなしの見た目を確かめる）。
	 */
	const SAMPLES: [string, string, string, string][] = [
		[
			'焼きたてのメロンパン',
			'Freshly baked melon bread',
			'ふわふわのメロンパン、写真からいい匂いがしたよ！みんなにもおすそわけ🍈',
			'Your fluffy melon bread looked so good! Sharing the joy with everyone 🍈',
		],
		[
			'推しのライブ当選',
			'Won tickets to a favorite live show',
			'当選おめでとう！当日まで毎日がたのしみになるね🎫',
			'Congrats! Every day until the show will feel exciting 🎫',
		],
		[
			'猫が膝に乗ってきた夜',
			'The night the cat climbed onto my lap',
			'あったかくて動けなくなるやつだ〜！しあわせのおすそわけ🐈',
			'The warm "can’t move now" moment! Sharing the happiness 🐈',
		],
		[
			'資格試験に合格',
			'Passed the certification exam',
			'こつこつ続けてきたの、ちゃんと届いたね。ほんとうにおめでとう！',
			'All that steady work paid off. Congratulations!',
		],
		[
			'とても長い見出しで折り返しと省略を確かめるためのテキスト',
			'A very long title to check wrapping and truncation in the card',
			'長い一言のときにカードの中でどう収まるかを確かめるための文章だよ。botたんはみんなの嬉しいを毎日ひとつずつ選んでいるよ。',
			'A long comment to check how the text fits in the card. botたん picks one happy thing every day.',
		],
	];
	const VIEWER = 'did:plc:viewer';

	let opened = $state(12);
	let mineDay = $state<number | undefined>(undefined);
	let version = $state(0);
	/** 3日目をミュートした相手のカードとして伏せる（SEASON-03）。 */
	let muteDay3 = $state(false);
	/** 5日目を書いた人のアカウントが使えないカードとして伏せる（SEASON-15）。 */
	let unavailableDay5 = $state(false);
	/** 6日目のアバターを読み込めない URL にする。 */
	let brokenAvatarDay6 = $state(false);
	/** みんなの飾りの人数（SEASON-18・19）。25日を開いたときだけ灯る。 */
	let people = $state(20);
	/** ゲストとして見る（自分のプレゼントなし）。 */
	let guest = $state(false);
	/** 自分がプレゼントカードの対象者か（SEASON-20）。 */
	let recipient = $state(true);
	/** 自分を7日のカードに選ばれた人にする。選ばれた人にはプレゼントが無い（SEASON-20）。 */
	let chosenViewer = $state(false);
	const CHOSEN_DAY = 7;
	/**
	 * カードに選ばれた人もみんなの飾りの対象者に入れる（古い AppView の応答）。25日には番号付きの
	 * 飾りと重ならないよう、クライアントがみんなの飾りから外す（SEASON-19）。
	 */
	let chosenInOrnaments = $state(true);
	/**
	 * 飾りにその人のプレゼントを付け、ゲストにも人を見せる（新しい AppView の応答、SEASON-19・27）。
	 * 外すと古い応答（プレゼントなし、ゲストには位置だけ）。
	 */
	let ornamentPresents = $state(true);
	/** ひと0をミュートした相手にする。AppView と同じく、飾りから人とプレゼントを外す。 */
	let muteOrnament0 = $state(false);
	/** プレゼントの手紙を開けたことにする。 */
	let presentOpened = $state(false);
	/** botたんが書いた個別の文面にする（外すと定型文、SEASON-23）。 */
	let personalPresent = $state(true);
	/** 個別の文面の例（ローカルの Gemma で書いた文面の形にそろえた）。 */
	const DEV_PRESENT_MESSAGE: AdventPresentMessage = {
		titleJa: '焼きたてのメロンパン',
		titleEn: 'Fresh melon bread',
		commentJa: 'はじめて焼いたメロンパン、とってもおいしそうだね！ありがとう、メリークリスマス！',
		commentEn: 'Your first homemade melon bread looks so good! Thank you, and Merry Christmas!',
	};

	/** AppView と同じく、最初は枠へ、それ以降は木の中のばらけた位置へ置く。 */
	function ornamentPositions(count: number): { x: number; y: number }[] {
		let seed = 7;
		const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		const sockets = [...ADVENT_ORNAMENT_SOCKETS].sort(() => rand() - 0.5);
		const days = adventSlots();
		// 日ごとの飾りと右下の番号札に隠れない位置（shared-configs の scatteredOrnamentPosition と同じ考え方）。
		const clear = (x: number, y: number) =>
			days.every(
				(slot) =>
					Math.hypot(x - slot.x, (y - slot.y) * 1.25) >= 4.4 &&
					Math.hypot(x - slot.x - 2.2, (y - slot.y - 1.9) * 1.25) >= 3.9,
			);
		return Array.from({ length: count }, (_, i) => {
			if (i < sockets.length) return sockets[i];
			for (let attempt = 0; attempt < 64; attempt += 1) {
				// 星より下（SEASON-22）。
				const y = 22 + rand() * 67;
				const half = treeHalfWidth(y) * 0.9 - 1;
				const x = 50 + (rand() * 2 - 1) * half;
				if (clear(x, y)) return { x: Math.round(x * 10), y: Math.round(y * 10) };
			}
			return sockets[i % sockets.length];
		});
	}
	const DEV_PRESENT_TOKEN = 'devPresentToken0000000';
	/** ほかの人のプレゼントの個別の文面。奇数番目だけに付け、偶数番目は定型文にする。 */
	const SAMPLE_PRESENT = (index: number): AdventPresentMessage => {
		const [titleJa, titleEn, commentJa, commentEn] = SAMPLES[index % SAMPLES.length];
		return { titleJa, titleEn, commentJa, commentEn };
	};

	const calendar = $derived.by<AdventCalendarView>(() => {
		// 25日はカードを選ばない（SEASON-01）。
		const cards: AdventCardView[] = Array.from(
			{ length: Math.min(opened, ADVENT_CARD_DAYS) },
			(_, index) => {
				const day = index + 1;
				const [titleJa, titleEn, commentJa, commentEn] = SAMPLES[index % SAMPLES.length];
				const mine = day === mineDay || (chosenViewer && day === CHOSEN_DAY);
				return {
					year: 2026,
					day,
					actor: {
						did: mine ? VIEWER : `did:plc:user${day}`,
						handle: mine ? 'me.bsky.social' : `user${day}.bsky.social`,
						displayName: mine ? 'わたし' : `ユーザー${day}`,
						...(day % 4 === 0
							? {}
							: {
									avatar:
										brokenAvatarDay6 && day === 6
											? '/dev-missing-avatar.png'
											: '/nagi_icon_512.png',
								}),
					},
					...(day % 5 === 0 ? {} : { postUri: `at://did:plc:user${day}/com.suibari.nagi.post/x` }),
					titleJa,
					titleEn,
					commentJa,
					commentEn,
					publishedAt: new Date(Date.UTC(2026, 11, day) - 9 * 3600_000).toISOString(),
				};
			},
		);
		const viewerDid = guest ? undefined : VIEWER;
		// 3つに1つはカードに選ばれた人（本番も選ばれた人は対象者に入る）。
		const chosenAuthors = chosenInOrnaments
			? cards.map((card) => card.actor).filter((actor) => actor.did !== VIEWER)
			: [];
		const ornaments: AdventOrnamentView[] = ornamentPositions(people)
			.flatMap((position, index): AdventOrnamentView[] => {
				const mine = index === Math.min(5, people - 1);
				// 新しい AppView は選ばれた人の飾りを返さない。
				if (mine && chosenViewer && !chosenInOrnaments) return [];
				const author = index % 3 === 1 ? chosenAuthors[(index - 1) / 3] : undefined;
				const did = mine ? VIEWER : `did:plc:person${index}`;
				// 新しい AppView はゲストにも人とプレゼントを付け、ミュートした相手にだけ付けない。
				const named =
					(viewerDid || ornamentPresents) && !(viewerDid && muteOrnament0 && index === 0);
				const gift = ornamentPresents && !author && !(mine && chosenViewer);
				return [
					{
						...position,
						...(named && gift
							? { present: index % 2 ? { message: SAMPLE_PRESENT(index) } : {} }
							: {}),
						...(named
							? {
									actor: author ?? {
										did,
										handle: mine ? 'me.bsky.social' : `person${index}.bsky.social`,
										displayName: mine ? 'わたし' : `ひと${index}`,
										...(index % 3 === 2 ? {} : { avatar: '/nagi_icon_512.png' }),
									},
								}
							: {}),
					},
				];
			})
			.sort((a, b) => a.y - b.y || a.x - b.x);
		const hidden = muteDay3 && opened >= 3;
		const unavailable = unavailableDay5 && opened >= 5;
		return {
			year: 2026,
			openedDay: opened,
			...(hidden ? { mutedDays: [3] } : {}),
			...(unavailable ? { unavailableDays: [5] } : {}),
			...(opened < 25
				? { nextOpenAt: new Date(Date.UTC(2026, 11, opened + 1) - 9 * 3600_000).toISOString() }
				: {}),
			cards: cards.filter(
				(card) => !(hidden && card.day === 3) && !(unavailable && card.day === 5),
			),
			...(opened >= 25 ? { ornaments } : {}),
			...(opened >= 25 && viewerDid && recipient && !chosenViewer
				? {
						present: {
							token: DEV_PRESENT_TOKEN,
							...(personalPresent ? { message: DEV_PRESENT_MESSAGE } : {}),
						},
					}
				: {}),
		};
	});

	async function loadPresent(token: string): Promise<AdventPresentView> {
		if (token !== DEV_PRESENT_TOKEN) throw new Error('not found');
		return {
			year: 2026,
			actor: {
				did: VIEWER,
				handle: 'me.bsky.social',
				displayName: 'わたし',
				avatar: '/nagi_icon_512.png',
			},
			...(personalPresent ? { message: DEV_PRESENT_MESSAGE } : {}),
		};
	}

	function showLetter() {
		mineDay = Math.min(opened, ADVENT_CARD_DAYS) || undefined;
		version += 1;
	}
</script>

<PageHeader title="アドカレ（開発用）" description="AppView なしでツリーとカードを確かめます。" />
<div class="controls">
	<label>
		開いた日数 {opened}
		<input type="range" min="0" max="25" bind:value={opened} />
	</label>
	<label>
		<input type="checkbox" bind:checked={muteDay3} />
		3日目をミュートした相手のカードにする
	</label>
	<label>
		<input type="checkbox" bind:checked={unavailableDay5} />
		5日目を表示できない人のカードにする
	</label>
	<label>
		<input type="checkbox" bind:checked={brokenAvatarDay6} />
		6日目のアバターを読み込めなくする
	</label>
	<label>
		みんなの飾りの人数 {people}
		<input type="range" min="1" max="200" bind:value={people} />
	</label>
	<label>
		<input type="checkbox" bind:checked={guest} />
		ゲストとして見る
	</label>
	<label>
		<input type="checkbox" bind:checked={recipient} />
		自分をプレゼントカードの対象者にする
	</label>
	<label>
		<input type="checkbox" bind:checked={chosenViewer} onchange={() => (version += 1)} />
		自分を{CHOSEN_DAY}日のカードに選ばれた人にする
	</label>
	<label>
		<input type="checkbox" bind:checked={chosenInOrnaments} />
		カードに選ばれた人もみんなの飾りの対象者に入れる
	</label>
	<label>
		<input type="checkbox" bind:checked={ornamentPresents} />
		ほかの人の飾りにプレゼントを付ける
	</label>
	<label>
		<input type="checkbox" bind:checked={muteOrnament0} />
		ひと0をミュートした相手にする
	</label>
	<label>
		<input type="checkbox" bind:checked={presentOpened} onchange={() => (version += 1)} />
		プレゼントの手紙を開けたことにする
	</label>
	<label>
		<input type="checkbox" bind:checked={personalPresent} onchange={() => (version += 1)} />
		プレゼントを個別の文面にする（外すと定型文）
	</label>
	<button type="button" onclick={showLetter} disabled={!opened}>
		{Math.min(opened, ADVENT_CARD_DAYS)}日目を自分のカードにして手紙を開ける
	</button>
</div>
{#key version}
	<AdventCalendar
		{calendar}
		viewerDid={guest ? undefined : VIEWER}
		openedDays={[...(presentOpened ? [25] : []), ...(chosenViewer ? [CHOSEN_DAY] : [])]}
		{loadPresent}
	/>
{/key}

<style>
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: center;
		margin-block-end: 12px;
	}
</style>
