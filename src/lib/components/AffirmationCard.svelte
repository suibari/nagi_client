<script lang="ts">
	import type { CardAttribute, CardRarity, CardView } from '$lib/api/types';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { isLineArt } from '$lib/cards/card-art';
	import { DRAWN_TIERS, type DrawnTier } from '$lib/cards/drawn-tier';

	let {
		card,
		revealUnowned = false,
		attributeGlow = false,
		detail = false,
		drawnTier,
	}: {
		card: CardView;
		/** ゲストが今引いた1枚など、所持化前でも表面を見せる表示専用フラグ。 */
		revealUnowned?: boolean;
		/** ゼンカツのお題と一致する属性を、カード面で示す。 */
		attributeGlow?: boolean;
		/** 詳細モーダルの1枚だけ、記録の行を足す（CARD-16）。 */
		detail?: boolean;
		/** 累計枚数による色（CARD-15）。本人のカード詳細でだけ渡す。 */
		drawnTier?: DrawnTier;
	} = $props();

	const ATTRIBUTE_ICON: Record<CardAttribute, string> = {
		light: '☀',
		dark: '🌑',
		fire: '🔥',
		water: '💧',
		wind: '🌪',
		earth: '🪨',
	};
	/*
	 * カード面のレアリティ表記。ロケールに関わらず英語で統一する（トレカの表記慣習に寄せる）。
	 * 内部の識別子は短縮形（N/R/SR/UR/AAR）のままで、ここは表示専用。
	 */
	const RARITY_LABEL: Record<CardRarity, string> = {
		N: 'Normal',
		R: 'Rare',
		SR: 'Super Rare',
		UR: 'Ultra Rare',
		AAR: 'All-Affirmation Rare',
	};
	const ATTRIBUTE_LABEL: Record<CardAttribute, () => string> = {
		light: m.cardAttributeLight,
		dark: m.cardAttributeDark,
		fire: m.cardAttributeFire,
		water: m.cardAttributeWater,
		wind: m.cardAttributeWind,
		earth: m.cardAttributeEarth,
	};

	const ja = $derived(i18n.locale === 'ja');
	const name = $derived(ja ? card.nameJa : card.nameEn);
	const race = $derived(ja ? card.raceJa : card.raceEn);
	const text = $derived(ja ? card.textJa : card.textEn);
	// 知らない属性のカードでも描画を止めない（アイコンと同じく空で出す）。
	const attributeLabel = $derived(ATTRIBUTE_LABEL[card.attribute]?.() ?? '');
	const sealLabel = $derived(
		attributeGlow ? m.zenkatsuRecommendedAttribute({ attribute: attributeLabel }) : attributeLabel,
	);
	/*
	 * 図鑑番号。段内の通し番号がそのままコレクションでの配置位置なので、
	 * この番号を見れば「何番目の枠のカードか」が分かる。
	 *
	 * 記念日カードは図鑑の枠を持たず、id には西暦*100+slot が入っていて番号として読めない。
	 * 代わりに「何年ぶんの1枚か」を出す（同じ記念日でも年が違えば別のカード）。
	 */
	const code = $derived(
		card.anniversary
			? String(card.year ?? Math.floor(card.id / 100))
			: `v${card.volume}-${String(card.id).padStart(3, '0')}`,
	);
	// 未所持カードでは背景を出さない。何のカードかを伏せる演出のほうが優先。
	const revealed = $derived(card.owned || revealUnowned);
	/*
	 * AppView が返す画像名には、記念日共通の名前と年別の名前がある。
	 * static/card-art に対応する画像が無い場合は、読み込み失敗で文字だけのカードへ戻す。
	 * 失敗した名前を覚えるだけなので、別のカードに差し替わればまた読みに行く。
	 */
	let missingArt = $state<string | undefined>();
	const art = $derived(revealed && card.art !== missingArt ? card.art : undefined);

	const TIER_LABEL: Record<DrawnTier, () => string> = {
		silver: m.cardTierSilver,
		gold: m.cardTierGold,
		red: m.cardTierRed,
		prism: m.cardTierPrism,
	};
	const tier = $derived(revealed ? drawnTier : undefined);
	const reachedTier = $derived(tier ? DRAWN_TIERS.indexOf(tier) : -1);
	// 日付は年月日の数字だけにする（トレカの刷り込みの体裁。ロケールで並びを変えない）。
	const firstDate = $derived.by(() => {
		const date = card.acquiredAt ? new Date(card.acquiredAt) : undefined;
		if (!date || Number.isNaN(date.getTime())) return undefined;
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
	});
	const hasRecord = $derived(detail && (!!firstDate || card.drawnTotal !== undefined));
</script>

<article
	class="card card-paper rarity-{card.rarity.toLowerCase()} attr-{card.attribute}"
	class:locked={!revealed}
	class:has-art={!!art}
	data-drawn-tier={tier}
	aria-label={revealed ? name : m.cardLocked()}
>
	<div class="card-surface">
		{#if art}
			<!--
				背景は background-image ではなく img で敷く。記念日カードのモーダルは一発勝負の
				演出なので、読み込みを eager に指定できるほうが確実。装飾なので alt は空。
			-->
			<img
				class="card-art"
				class:line-art={isLineArt(art)}
				src="/card-art/{art}.webp"
				alt=""
				aria-hidden="true"
				loading="eager"
				decoding="async"
				onerror={() => (missingArt = art)}
			/>
			<div class="card-art-veil" aria-hidden="true"></div>
		{:else if revealed}
			<div class="card-pattern" aria-hidden="true"></div>
		{/if}
		{#if revealed}
			<header class="name-plate">
				<h3 class="card-name">
					{#if tier === 'prism'}<span class="name-edge" aria-hidden="true">{name}</span>{/if}
					<span class="name-fill" data-tilt-foil>{name}</span>
				</h3>
				<span
					class="attr-seal"
					class:attribute-glow={attributeGlow}
					title={sealLabel}
					aria-label={sealLabel}
				>
					{[...attributeLabel].length === 1 ? attributeLabel : ATTRIBUTE_ICON[card.attribute]}
				</span>
			</header>
			<div class="rarity-row">
				{#if (card.duplicateCount ?? 1) > 1}
					<span class="card-dupe">×{card.duplicateCount}</span>
				{/if}
				<span class="card-rarity">{RARITY_LABEL[card.rarity]}</span>
				<span class="rarity-seal" aria-hidden="true">{card.rarity}</span>
			</div>
			<div class="effect-box">
				{#if !art}<span class="card-emblem" aria-hidden="true"></span>{/if}
				<span class="effect-race">{m.cardRaceBracket({ race })}</span>
				<p class="card-text">{text}</p>
				<span class="effect-stats">
					<span class="card-stamp">{code}</span>
					<span class="effect-numbers"><b>ATK</b>/{card.atk}<b>DEF</b>/{card.def}</span>
				</span>
			</div>
			{#if hasRecord}
				<footer class="card-record">
					{#if firstDate}<span>{m.cardFaceFirst()} {firstDate}</span>{/if}
					{#if card.drawnTotal !== undefined}
						<span>{m.cardFaceDrawn({ total: card.drawnTotal })}</span>
						<span
							class="tier-ladder"
							role="img"
							aria-label={tier
								? m.cardFaceTier({ tier: TIER_LABEL[tier]() })
								: m.cardFaceTierNone()}
						>
							{#each DRAWN_TIERS as step, i (step)}
								<i class="tier-step tier-{step}" class:on={i <= reachedTier}></i>
							{/each}
						</span>
					{/if}
				</footer>
			{/if}
		{:else}
			<!-- 未所持。枠と番号は見せて「どこが空いているか」を分からせ、中身は伏せる。 -->
			<div class="card-silhouette">
				<span class="card-qmark" aria-hidden="true">?</span>
				<span class="card-stamp">{code}</span>
			</div>
		{/if}
	</div>
</article>

<style>
	/*
	 * 大きさの基準になる器。cqi は器そのものには効かないので、縁と余白は内側の .card-surface に
	 * 持たせ、寸法をすべて cqi にして、どの幅でも同じ顔をそのまま縮める（CARD-16）。
	 */
	.card {
		--rarity-ink: var(--card-rarity-n);
		--detail-ink: var(--rarity-ink);
		--plate-line: color-mix(in srgb, var(--attr-ink) 30%, #8a6a22);
		/* 1px の線。小さい表示では面に対して太くなりすぎないよう細らせる。 */
		--hairline: clamp(0.5px, 0.34cqi, 1px);
		--rim: linear-gradient(
			135deg,
			color-mix(in srgb, var(--rim-tone) 60%, #000),
			color-mix(in srgb, var(--rim-tone) 45%, #fff) 30%,
			var(--rim-tone) 50%,
			color-mix(in srgb, var(--rim-tone) 35%, #fff) 70%,
			color-mix(in srgb, var(--rim-tone) 60%, #000)
		);
		/*
		 * 名前の札と効果欄の外側を属性の色で塗る。白い紙の面の上に淡く刷る程度にとどめ、
		 * その上の文字（レア度の表記）も読める濃さを保つ。
		 */
		--frame: linear-gradient(
			165deg,
			color-mix(in srgb, var(--attr-ink) 30%, #fff),
			color-mix(in srgb, var(--attr-ink) 14%, #fff) 48%,
			color-mix(in srgb, var(--attr-ink) 30%, #fff)
		);
		position: relative;
		inline-size: 100%;
		aspect-ratio: 59 / 86;
		border-radius: var(--radius-s);
		background: var(--card-face);
		color: var(--card-ink);
		text-align: start;
		box-shadow: var(--shadow-card);
		container-type: inline-size;
		/* 中の z-index を外へ漏らさない。手札の「休み」などの札はカードの上に重なる。 */
		isolation: isolate;
		overflow: hidden;
	}
	.card-surface {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		gap: 1.87cqi;
		padding: 1.4cqi 1.67cqi 1.13cqi;
		border: 3.33cqi solid transparent;
		border-radius: inherit;
		background-image: var(--frame), var(--rim);
		background-origin: border-box;
		background-clip: padding-box, border-box;
		box-shadow:
			inset 0 0 0 var(--hairline) rgb(255 240 190 / 0.9),
			inset 0 0 0 calc(var(--hairline) * 2) color-mix(in srgb, #8a6a22 45%, transparent);
		overflow: hidden;
	}

	/* --- レア度の縁。N 黒・R 青・SR 紫の金属、UR は金の箔、虹は AAR だけ --- */
	.rarity-n {
		--rim-tone: #3a414a;
	}
	.rarity-r {
		--rim-tone: var(--card-rarity-r);
		--rarity-ink: var(--card-rarity-r);
	}
	.rarity-sr {
		--rim-tone: var(--card-rarity-sr);
		--rarity-ink: var(--card-rarity-sr);
	}
	.rarity-ur {
		--rim: var(--card-foil-ur);
		--rarity-ink: var(--card-rarity-ur);
	}
	.rarity-aar {
		--rim: var(--card-foil-aar);
		--rarity-ink: var(--card-rarity-aar);
	}
	.rarity-ur .card-surface {
		background-size:
			auto,
			300% 300%;
	}
	.rarity-aar .card-surface {
		background-size:
			auto,
			400% 400%;
		animation: card-foil 6s linear infinite;
	}
	@keyframes card-foil {
		0%,
		100% {
			background-position:
				0 0,
				0% 50%;
		}
		50% {
			background-position:
				0 0,
				100% 50%;
		}
	}

	.attr-light {
		--attr-ink: var(--card-attr-light);
	}
	.attr-dark {
		--attr-ink: var(--card-attr-dark);
	}
	.attr-fire {
		--attr-ink: var(--card-attr-fire);
	}
	.attr-water {
		--attr-ink: var(--card-attr-water);
	}
	.attr-wind {
		--attr-ink: var(--card-attr-wind);
	}
	.attr-earth {
		--attr-ink: var(--card-attr-earth);
	}
	.card[data-drawn-tier] {
		--detail-ink: var(--tier-line);
		--plate-line: var(--tier-line);
	}

	/*
	 * 背景の絵はカードいっぱいに敷く。ずらして置くと必ずどこかに地の色の帯ができるので、
	 * inset は 0 に固定する。絵の中の「どこを見せるか」を寄せたいときは、
	 * カード比（59:86）より縦長の画像を用意して --card-art-position で選ぶ
	 * （cover が溢れたぶんを切るので、この方法なら隙間が出ない）。
	 */
	.card-art {
		position: absolute;
		inset: 0;
		inline-size: 100%;
		block-size: 100%;
		object-fit: cover;
		object-position: var(--card-art-position);
	}
	.card-art.line-art {
		filter: var(--card-line-art-filter);
	}
	.card-art-veil {
		position: absolute;
		inset: 0;
		background: linear-gradient(
			to bottom,
			color-mix(in srgb, var(--card-face) 88%, transparent) 0%,
			color-mix(in srgb, var(--card-face) var(--card-art-veil-min), transparent) 16%,
			color-mix(in srgb, var(--card-face) var(--card-art-veil-min), transparent) 64%,
			color-mix(in srgb, var(--card-face) 86%, transparent) 100%
		);
	}
	/* 絵の無いカードの地紋。細い斜線で刷りの質感を出す。 */
	.card-pattern {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: repeating-linear-gradient(
			135deg,
			transparent 0 2cqi,
			color-mix(in srgb, var(--detail-ink) 14%, transparent) 2cqi 2.2cqi
		);
	}
	/* 絵と地紋の上に文字を出す。 */
	.name-plate,
	.rarity-row,
	.effect-box,
	.card-record {
		position: relative;
		z-index: 1;
	}

	/* 名前の札。金の細い外枠と内側の白い線で、縁から一段浮いた板に見せる。 */
	.name-plate {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1.6cqi;
		padding: 1.6cqi 1.87cqi 1.6cqi 2.67cqi;
		border: var(--hairline) solid var(--plate-line);
		border-radius: 1cqi;
		background: var(--card-face);
		box-shadow:
			0 0 0 var(--hairline) color-mix(in srgb, #e9c46a 70%, transparent),
			inset 0 0 0 var(--hairline) rgb(255 255 255 / 0.9),
			inset 0 calc(var(--hairline) * -2) 0 color-mix(in srgb, var(--plate-line) 25%, transparent),
			0 var(--hairline) 0 rgb(0 0 0 / 0.08);
	}
	.card:is(.rarity-r, .rarity-sr, .rarity-ur, .rarity-aar):not([data-drawn-tier]) .name-plate {
		border-color: var(--rarity-ink);
	}
	.card-name {
		position: relative;
		flex: 1;
		min-inline-size: 0;
		margin: 0;
		font-size: 7.2cqi;
		line-height: 1.2;
		font-weight: 700;
		letter-spacing: -0.01em;
	}
	.name-fill {
		position: relative;
	}
	/* 右上の属性の丸印。属性の色の玉に、属性の字（英語ではアイコン）を白く抜く。 */
	.attr-seal {
		position: relative;
		display: inline-grid;
		flex-shrink: 0;
		place-items: center;
		inline-size: 8.55cqi;
		/* 端数のままだと縦と横が別々に画素へ丸められ、小さい表示で楕円になる。 */
		inline-size: round(8.55cqi, 1px);
		aspect-ratio: 1;
		border: 0.5cqi solid #f3d27a;
		border-radius: 50%;
		background: radial-gradient(
			circle at 35% 30%,
			color-mix(in srgb, var(--attr-ink) 55%, #fff),
			var(--attr-ink) 55%,
			color-mix(in srgb, var(--attr-ink) 70%, #000)
		);
		box-shadow:
			0 0 0 var(--hairline) color-mix(in srgb, #7d5a1c 70%, transparent),
			inset 0 -0.34cqi 0.67cqi rgb(0 0 0 / 0.3);
		color: #fff;
		font-size: 4.68cqi;
		font-weight: 800;
		line-height: 1;
		text-shadow: 0 0.34cqi 0.34cqi rgb(0 0 0 / 0.45);
	}
	/* お題と一致する属性。丸印の外側に属性の色の光を広げる。 */
	.attr-seal.attribute-glow::before {
		content: '';
		position: absolute;
		inset: -0.5cqi;
		border-radius: 50%;
		box-shadow:
			0 0 0 0.9cqi color-mix(in srgb, var(--attr-ink) 55%, transparent),
			0 0 3cqi 1.8cqi var(--attr-ink);
		pointer-events: none;
		animation: attribute-pulse 2.8s ease-in-out infinite;
	}
	@keyframes attribute-pulse {
		0%,
		50%,
		100% {
			opacity: 0.3;
		}
		25%,
		75% {
			opacity: 0.9;
		}
	}

	/* 名前の下の段。左に重ねた回数、右にレア度の表記と印を置く。 */
	.rarity-row {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 1.87cqi;
		padding-inline: 1.07cqi;
		font-size: 5.4cqi;
	}
	.card-rarity {
		font-size: 0.85em;
		font-weight: 700;
		line-height: 1.25;
		letter-spacing: 0.02em;
		white-space: nowrap;
		color: color-mix(in srgb, var(--rarity-ink) 72%, var(--card-ink));
	}
	/* 絵の上に直に乗るので、白い札を敷いて読めるようにする。 */
	.has-art .card-rarity {
		padding: 0.05em 0.5em;
		border-radius: var(--radius-pill);
		background: color-mix(in srgb, var(--card-face) 88%, transparent);
	}
	.rarity-seal {
		display: inline-grid;
		place-items: center;
		min-inline-size: 2.1em;
		block-size: 2.1em;
		min-inline-size: round(2.1em, 1px);
		block-size: round(2.1em, 1px);
		padding-inline: 0.25em;
		border: var(--hairline) solid var(--rarity-ink);
		border-radius: var(--radius-pill);
		background: color-mix(in srgb, var(--rarity-ink) 14%, var(--card-face));
		color: color-mix(in srgb, var(--rarity-ink) 70%, var(--card-ink));
		font-size: 0.78em;
		font-weight: 800;
		line-height: 1;
	}
	/* 同種を引き直した回数。世界に1枚という建て付けなので枚数ではなく「重ねた回数」。 */
	.card-dupe {
		margin-inline-end: auto;
		padding: 0.05em 0.4em;
		border-radius: var(--radius-pill);
		/* 面はテーマによらず白なので、テーマのアクセント面ではなく白地の上の色にする。 */
		background: color-mix(in srgb, var(--accent) 16%, var(--card-face));
		color: color-mix(in srgb, var(--accent) 72%, var(--card-ink));
		font-size: 0.92em;
		font-weight: 700;
		line-height: 1.25;
	}

	/* 下の効果欄。上に種族、罫線の下に左の番号と右の攻守を置く。 */
	.effect-box {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 1.07cqi;
		padding: 2.13cqi 2.93cqi 1.6cqi;
		border: var(--hairline) solid var(--plate-line);
		border-radius: 1cqi;
		background: var(--card-face);
		box-shadow:
			0 0 0 var(--hairline) color-mix(in srgb, #e9c46a 70%, transparent),
			inset 0 0 0 var(--hairline) rgb(255 255 255 / 0.9);
		overflow: hidden;
	}
	/* 絵のあるカードでは内容ぶんの高さに縮めて下端へ寄せ、中央を絵のために空ける。 */
	.has-art .effect-box {
		flex: 0 0 auto;
		margin-block-start: auto;
		background: color-mix(in srgb, var(--card-face) 84%, transparent);
		backdrop-filter: blur(1cqi);
	}
	/*
	 * 効果欄の透かし。凪のマーク（アプリのアイコンと同じ素材）を、細い同心円と放射の飾りで囲む。
	 * マークは画像をマスクにして段階・レア度の色で塗り、文字の下に薄く敷く。
	 */
	.card-emblem {
		position: absolute;
		inset-block-end: 10.8cqi;
		inset-inline-end: 3.6cqi;
		inline-size: 39.6cqi;
		aspect-ratio: 1;
		pointer-events: none;
	}
	.card-emblem::before,
	.card-emblem::after {
		content: '';
		position: absolute;
	}
	.card-emblem::before {
		inset: 0;
		border-radius: 50%;
		background:
			radial-gradient(
				circle,
				transparent 0 58%,
				color-mix(in srgb, var(--detail-ink) 55%, transparent) 58% 59.5%,
				transparent 59.5% 64%,
				color-mix(in srgb, var(--detail-ink) 45%, transparent) 64% 65%,
				transparent 65%
			),
			repeating-conic-gradient(
				color-mix(in srgb, var(--detail-ink) 40%, transparent) 0 1deg,
				transparent 1deg 7.5deg
			);
		/* 放射の飾りは外側の輪にだけ出し、内側（マークの周り）は同心円だけにする。 */
		mask-image:
			radial-gradient(circle, transparent 0 66%, #000 67% 88%, transparent 98%),
			radial-gradient(circle, #000 0 66%, transparent 66%);
		opacity: 0.55;
	}
	.card-emblem::after {
		inset: 24%;
		background: var(--detail-ink);
		-webkit-mask: url('/nagi_icon_trans.png') center / contain no-repeat;
		mask: url('/nagi_icon_trans.png') center / contain no-repeat;
		opacity: 0.32;
	}
	.effect-race,
	.card-text,
	.effect-stats {
		position: relative;
	}
	.effect-race {
		font-size: 4.68cqi;
		font-weight: 700;
	}
	.card-text {
		flex: 1;
		margin: 0;
		font-size: 5.04cqi;
		line-height: 1.5;
	}
	.effect-stats {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5em;
		padding-block-start: 1.07cqi;
		border-block-start: var(--hairline) solid color-mix(in srgb, var(--card-ink) 55%, transparent);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.card-stamp {
		font-size: 3.78cqi;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.02em;
		color: var(--rarity-ink);
	}
	.effect-numbers {
		display: inline-flex;
		gap: 0.15em;
		font-size: 5.04cqi;
		font-weight: 700;
	}
	.effect-numbers b {
		font-weight: 800;
	}
	.effect-numbers b:nth-of-type(2) {
		margin-inline-start: 0.6em;
	}

	/* 記録の行。詳細モーダルの1枚にだけ付く。 */
	.card-record {
		display: flex;
		align-items: center;
		gap: 2.4cqi;
		font-size: 3.78cqi;
		white-space: nowrap;
		color: var(--card-ink-muted);
		font-variant-numeric: tabular-nums;
	}
	.has-art .card-record {
		text-shadow: 0 1px 3px var(--card-face);
	}
	.tier-ladder {
		display: inline-flex;
		flex-shrink: 0;
		gap: 0.2em;
	}
	.tier-step {
		inline-size: 1.25em;
		block-size: 0.7em;
		border-radius: 2px;
		border: 1px solid color-mix(in srgb, var(--tier-line) 70%, transparent);
	}
	.tier-step.on {
		border-color: transparent;
		background: var(--tier-foil);
	}

	/* --- 未所持 --- */
	.locked {
		background: var(--bg-inset);
		box-shadow: none;
	}
	.locked .card-surface {
		border: 2px dashed var(--card-locked);
		background: none;
		box-shadow: none;
		animation: none;
	}
	.card-silhouette {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1.6cqi;
	}
	.card-qmark {
		font-size: 22cqi;
		font-weight: 700;
		line-height: 1;
		color: var(--card-locked);
	}
	.locked .card-stamp {
		font-size: 5cqi;
		color: var(--card-locked);
	}

	/*
	 * 累計枚数による色（CARD-15）。レア度の光は枠とカード全体にかかるので、こちらは名前の文字と
	 * 絵柄・罫線・札・印だけを塗り、面には何も重ねない。
	 * 文字の塗りは白い面に対して読める濃さの色だけで組む（明るい箔色は罫線や札の縁にだけ使う）。
	 * ぼかしの影は字の輪郭をにじませるので使わず、細い縁取りで輪郭を立てる。
	 */
	.card[data-drawn-tier='silver'],
	.tier-silver {
		--tier-ink: #3d4651;
		--tier-text: linear-gradient(100deg, #3d4651, #66717d 40%, #46505b 58%, #5e6975 80%, #3d4651);
		--tier-foil: linear-gradient(100deg, #5b6570, #c2cad2 40%, #6d7883 56%, #b3bdc6 80%, #5b6570);
		--tier-line: #8e99a4;
	}
	.card[data-drawn-tier='gold'],
	.tier-gold {
		--tier-ink: #6b4606;
		--tier-text: linear-gradient(100deg, #6b4606, #9a6b0c 40%, #74500a 58%, #94680f 80%, #6b4606);
		--tier-foil: linear-gradient(100deg, #83560a, #e7b52c 36%, #94640f 54%, #f2c94f 76%, #83560a);
		--tier-line: #c9962a;
	}
	.card[data-drawn-tier='red'],
	.tier-red {
		--tier-ink: #7a0f20;
		--tier-text: linear-gradient(100deg, #7a0f20, #b3223a 40%, #8a1426 58%, #a81d33 80%, #7a0f20);
		--tier-foil: linear-gradient(100deg, #760d1e, #dc3a50 38%, #981427 56%, #ef6b7d 78%, #760d1e);
		--tier-line: #cc3a4e;
	}
	/*
	 * プリズム。銀を基調に、傾きで虹の干渉色と白い照りが字の上を走る。
	 * 明るい銀の字は白い札の上では読めないので、濃い縁取りの縁文字にして輪郭を立てる。
	 * 虹は `color` の合成で色味だけを乗せ、明るさは銀のまま保つ（字の明るさが縁との差を保つ）。
	 */
	.card[data-drawn-tier='prism'],
	.tier-prism {
		--tier-ink: #2f3842;
		--tier-edge: #26303b;
		--tier-chrome: linear-gradient(
			180deg,
			#ffffff 0%,
			#e3e8ee 34%,
			#aab5c0 50%,
			#eef2f6 64%,
			#c9d1d9 100%
		);
		--tier-spectrum: linear-gradient(
			100deg,
			rgb(255 92 170 / 0.6),
			rgb(255 196 64 / 0.6) 14%,
			rgb(64 224 150 / 0.6) 28%,
			rgb(64 170 255 / 0.6) 42%,
			rgb(170 110 255 / 0.6) 56%,
			rgb(255 92 170 / 0.6) 70%,
			rgb(255 196 64 / 0.6) 84%,
			rgb(64 224 150 / 0.6)
		);
		--tier-glint: linear-gradient(
			105deg,
			transparent 44%,
			rgb(255 255 255 / 0.95) 50%,
			transparent 56%
		);
		--tier-stripes: repeating-linear-gradient(
			90deg,
			#5b6672 0 1.4px,
			#a3aeb9 1.4px 2.4px,
			#f4f8fb 2.4px 3px,
			#6f7a86 3px 4.4px,
			#c3ccd5 4.4px 5.2px,
			#ffffff 5.2px 5.7px,
			#5b6672 5.7px 7.2px
		);
		--tier-foil: var(--tier-stripes);
		/* 横に走る罫線は、縦縞だと点線に見えるので、横へ流れる銀の照りにする。 */
		--tier-rule: linear-gradient(
			90deg,
			#7c8894,
			#f4f8fb 14%,
			#9aa5b0 30%,
			#ffffff 46%,
			#8a96a2 62%,
			#e2e8ee 80%,
			#7c8894
		);
		--tier-line: #8f9eac;
	}
	.card[data-drawn-tier] .name-fill {
		background: var(--tier-text);
		background-size:
			250% 100%,
			auto;
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
		-webkit-text-stroke: 0.35px var(--tier-ink);
	}
	/*
	 * プリズムは縁文字。下の層（name-edge）に濃い縁を描き、上の層の字を明るい銀で塗る。
	 * 縁は text-stroke だと角が尖るので、ぼかしの無い影を周りに並べて太らせる。
	 * --foil-gx / --foil-gy は CardTilt が傾きから字の要素へ直に渡す（-1〜1）。照りは指の側へ、
	 * 虹は逆向きに速く流して、角度で色が変わって見せる。
	 */
	.name-edge {
		position: absolute;
		inset: 0;
		color: var(--tier-edge);
		-webkit-text-stroke: 0.06em var(--tier-edge);
		text-shadow:
			0.07em 0 0 var(--tier-edge),
			-0.07em 0 0 var(--tier-edge),
			0 0.07em 0 var(--tier-edge),
			0 -0.07em 0 var(--tier-edge),
			0.05em 0.05em 0 var(--tier-edge),
			-0.05em 0.05em 0 var(--tier-edge),
			0.05em -0.05em 0 var(--tier-edge),
			-0.05em -0.05em 0 var(--tier-edge);
		user-select: none;
	}
	.card[data-drawn-tier='prism'] .name-fill {
		background-image: var(--tier-glint), var(--tier-spectrum), var(--tier-chrome);
		background-size:
			300% 100%,
			240% 100%,
			100% 100%;
		background-position:
			calc(38% - var(--foil-gx, 0) * 30% - var(--foil-gy, 0) * 10%) 0,
			calc(30% + var(--foil-gx, 0) * 50% + var(--foil-gy, 0) * 25%) 0,
			0 0;
		background-blend-mode: normal, color, normal;
		-webkit-text-stroke: 0;
	}
	/* 札・欄の縁（--plate-line）と印の縁を、段階の色にする。 */
	.card[data-drawn-tier] .rarity-seal {
		border-color: var(--tier-line);
	}
	/* 印は小さいので、縦縞の箔を地に敷く（字は濃い色のまま）。 */
	.card[data-drawn-tier='prism'] .rarity-seal {
		background: var(--tier-stripes);
		color: var(--tier-ink);
		text-shadow:
			0 0 2px white,
			0 0 2px white;
	}
	/* 名前の札と効果欄の縁を、銀の二重線にする。 */
	.card[data-drawn-tier='prism'] .name-plate,
	.card[data-drawn-tier='prism'] .effect-box {
		border-image: none;
		border-color: #8f9eac;
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.95),
			inset 0 0 0 2px #c3ccd5;
	}
	.card[data-drawn-tier='prism'] .effect-stats {
		border-block-start: 1.5px solid transparent;
		border-image: var(--tier-rule) 1;
	}
	@media (prefers-reduced-motion: reduce) {
		.attr-seal.attribute-glow::before {
			animation: none;
			opacity: 0.7;
		}
		.rarity-aar .card-surface {
			animation: none;
		}
	}
</style>
