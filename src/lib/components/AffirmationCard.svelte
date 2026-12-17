<script lang="ts">
	import type { CardAttribute, CardRarity, CardView } from '$lib/api/types';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { isLineArt } from '$lib/cards/card-art';
	import { DRAWN_TIERS, type DrawnTier } from '$lib/cards/drawn-tier';

	let {
		card,
		size = 'grid',
		revealUnowned = false,
		attributeGlow = false,
		detail = false,
		drawnTier,
	}: {
		card: CardView;
		/** grid = コレクション一覧、full = ドロー演出や詳細で1枚だけ大きく出すとき。 */
		size?: 'grid' | 'full';
		/** ゲストが今引いた1枚など、所持化前でも表面を見せる表示専用フラグ。 */
		revealUnowned?: boolean;
		/** ゼンカツのお題と一致する属性を、カード面で示す。 */
		attributeGlow?: boolean;
		/** 詳細モーダルの1枚だけ、地紋・飾り紋・印・記録の行を足す（CARD-16）。 */
		detail?: boolean;
		/** 累計枚数による色（CARD-17）。本人のカード詳細でだけ渡す。 */
		drawnTier?: DrawnTier;
	} = $props();

	/** 属性は絵文字1つで表す（イラスト枠を持たない構成なので、ここが唯一の絵柄）。 */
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
	/*
	 * 図鑑番号。段内の通し番号がそのままコレクションでの配置位置なので、
	 * この番号を見れば「何番目の枠のカードか」が分かる。
	 * レアリティは枠のデザインと配置位置で示すので、カード面には出さない。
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
	 * AppView は記念日カードに画像の有無を問わず `anniv-{id}` を送ってくる。絵は
	 * static/card-art に置いたものだけが出て、無いものは読み込み失敗で文字だけのカードへ戻す。
	 * 失敗した名前を覚えるだけなので、別のカードに差し替わればまた読みに行く。
	 */
	let missingArt = $state<string | undefined>();
	const art = $derived(revealed && card.art !== missingArt ? card.art : undefined);

	// 名前の下の印の列（トレカのレベルの星の位置）。数はレア度で決める。
	const RARITY_MARKS: Record<CardRarity, number> = { N: 1, R: 2, SR: 3, UR: 4, AAR: 5 };

	const TIER_LABEL: Record<DrawnTier, () => string> = {
		silver: m.cardTierSilver,
		gold: m.cardTierGold,
		red: m.cardTierRed,
		prism: m.cardTierPrism,
	};
	const showDetail = $derived(detail && revealed);
	const tier = $derived(revealed ? drawnTier : undefined);
	const reachedTier = $derived(tier ? DRAWN_TIERS.indexOf(tier) : -1);
	// 日付は年月日の数字だけにする（トレカの刷り込みの体裁。ロケールで並びを変えない）。
	const firstDate = $derived.by(() => {
		const date = card.acquiredAt ? new Date(card.acquiredAt) : undefined;
		if (!date || Number.isNaN(date.getTime())) return undefined;
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
	});
	const hasRecord = $derived(!!firstDate || card.drawnTotal !== undefined);
</script>

<article
	class="card card-paper rarity-{card.rarity.toLowerCase()} attr-{card.attribute} size-{size}"
	class:locked={!revealed}
	class:has-art={!!art}
	class:detail={showDetail}
	data-drawn-tier={tier}
	aria-label={revealed ? name : m.cardLocked()}
>
	{#if showDetail}
		<div class="detail-pattern" aria-hidden="true"></div>
	{/if}
	{#if art && !showDetail}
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
	{/if}
	{#if revealed && showDetail}
		<!--
			詳細の1枚（CARD-16）。トレカの表面の組み立てに倣い、枠で囲んだ名前の札と右上の属性の丸印、
			名前の下の印の列、内側に影を落とした絵の窓、下の効果欄（左下に番号、右下に攻守）で組む。
		-->
		<header class="card-head name-plate">
			<h3 class="card-name">
				{#if tier === 'prism'}<span class="name-edge" aria-hidden="true">{name}</span>{/if}
				<span class="name-fill" data-tilt-foil>{name}</span>
			</h3>
			<span class="attr-seal" title={attributeLabel} aria-label={attributeLabel}>
				{[...attributeLabel].length === 1 ? attributeLabel : ATTRIBUTE_ICON[card.attribute]}
			</span>
		</header>
		<div class="card-meta level-row">
			<span class="rarity-seal" aria-hidden="true">{card.rarity}</span>
			<span class="card-rarity">{RARITY_LABEL[card.rarity]}</span>
			<span class="level-marks" aria-hidden="true">
				{#each { length: RARITY_MARKS[card.rarity] } as _, i (i)}<i class="level-mark"></i>{/each}
			</span>
		</div>
		<div class="art-window" aria-hidden="true">
			{#if art}
				<img
					class="window-art"
					class:line-art={isLineArt(art)}
					src="/card-art/{art}.webp"
					alt=""
					loading="eager"
					decoding="async"
					onerror={() => (missingArt = art)}
				/>
			{:else}
				<span class="detail-rosette"></span>
				<!-- ☀ や 🌪 は文字の表示が既定なので、絵文字として描かせる（U+FE0F）。 -->
				<span class="window-icon">{ATTRIBUTE_ICON[card.attribute]}&#xFE0F;</span>
			{/if}
		</div>
		<div class="card-text effect-box">
			<span class="effect-race">{m.cardRaceBracket({ race })}</span>
			<p class="card-text-body">{text}</p>
			<span class="effect-stats">
				<span class="card-stamp">{code}</span>
				<span class="effect-numbers"><b>ATK</b>/{card.atk}<b>DEF</b>/{card.def}</span>
			</span>
		</div>
		{#if hasRecord}
			<footer class="card-foot">
				<span class="card-record">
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
				</span>
			</footer>
		{/if}
	{:else if revealed}
		<header class="card-head">
			<h3 class="card-name">{name}</h3>
			<span
				class="card-attr"
				class:attribute-glow={attributeGlow}
				title={attributeGlow
					? m.zenkatsuRecommendedAttribute({ attribute: attributeLabel })
					: attributeLabel}
				aria-label={attributeGlow
					? m.zenkatsuRecommendedAttribute({ attribute: attributeLabel })
					: attributeLabel}
			>
				{ATTRIBUTE_ICON[card.attribute]}
			</span>
		</header>
		<div class="card-meta">
			<span class="card-race">{m.cardRaceBracket({ race })}</span>
			<span class="card-rarity">{RARITY_LABEL[card.rarity]}</span>
		</div>
		<p class="card-text">{text}</p>
		<footer class="card-foot">
			<span class="card-stats">
				<b>ATK</b>/{card.atk} <b>DEF</b>/{card.def}
			</span>
			<span class="card-stamp">{code}</span>
		</footer>
	{/if}
	{#if revealed}
		{#if (card.duplicateCount ?? 1) > 1}
			<span class="card-dupe">×{card.duplicateCount}</span>
		{/if}
	{:else}
		<!-- 未所持。枠と番号は見せて「どこが空いているか」を分からせ、中身は伏せる。 -->
		<div class="card-silhouette">
			<span class="card-qmark" aria-hidden="true">?</span>
			<span class="card-stamp">{code}</span>
		</div>
	{/if}
</article>

<style>
	.card {
		position: relative;
		display: flex;
		flex-direction: column;
		text-align: start;
		gap: 0.4rem;
		padding: 0.55rem 0.6rem 0.5rem;
		/* 遊戯王リスペクトの縦長。イラスト枠が無いぶんフレーバーに面積を割く。 */
		aspect-ratio: 59 / 86;
		border: 2px solid var(--card-rarity-n);
		border-radius: var(--radius-s);
		background: var(--card-face);
		color: var(--card-ink);
		box-shadow: var(--shadow-card);
		container-type: inline-size;
		overflow: hidden;
	}
	.card.size-full {
		inline-size: min(100%, 300px);
		padding: 0.8rem 0.85rem 0.7rem;
	}

	/*
	 * 背景つきカード。イラスト枠を持たない構成のまま、絵をカード全面に敷いて文字を上に乗せる。
	 *
	 * ここで一番大事なのは「絵が見える面積を確保する」こと。フレーバー欄は元々 flex:1 で
	 * カードの中央から下を丸ごと占有していて、そのままだとキャラの顔が完全に隠れる。
	 * 背景があるときだけ内容ぶんの高さに縮めて下端へ寄せ、中央を絵のために空ける。
	 * 濃さと位置のノブは tokens.css に集約する（絵ごとに最適値が変わるため）。
	 */
	/*
	 * 絵はカードいっぱいに敷く。ずらして置くと必ずどこかに地の色の帯ができるので、
	 * inset は 0 に固定する。絵の中の「どこを見せるか」を寄せたいときは、
	 * カード比（59:86）より縦長の画像を用意して --card-art-position で選ぶ
	 * （cover が溢れたぶんを切るので、この方法なら隙間が出ない）。
	 */
	.card-art {
		position: absolute;
		inset: 0;
		z-index: 0;
		inline-size: 100%;
		block-size: 100%;
		object-fit: cover;
		object-position: var(--card-art-position);
	}
	.card-art.line-art {
		filter: var(--card-line-art-filter);
	}
	/* 図鑑の升目は文字が小さく、絵をそのまま出すと名前もフレーバーも潰れる。 */
	.card.size-grid .card-art {
		opacity: var(--card-art-grid-opacity);
	}
	.card-art-veil {
		position: absolute;
		inset: 0;
		z-index: 0;
		background: linear-gradient(
			to bottom,
			color-mix(in srgb, var(--card-face) 88%, transparent) 0%,
			color-mix(in srgb, var(--card-face) var(--card-art-veil-min), transparent) 16%,
			color-mix(in srgb, var(--card-face) var(--card-art-veil-min), transparent) 64%,
			color-mix(in srgb, var(--card-face) 86%, transparent) 100%
		);
	}
	/* 背景の上に文字を出す。z-index を持たない子は絵に隠れてしまう。 */
	.card.has-art > :not(.card-art):not(.card-art-veil) {
		position: relative;
		z-index: 1;
	}
	/*
	 * 中央を絵に明け渡す。margin-block-start:auto でフレーバーと ATK/DEF を下端へ寄せ、
	 * flex:1 を外して内容ぶんの高さにする（元の版はここが伸びて絵を全部覆っていた）。
	 */
	.card.has-art .card-text {
		flex: 0 0 auto;
		margin-block-start: auto;
		background: color-mix(in srgb, var(--card-face-band) var(--card-art-band-alpha), transparent);
		backdrop-filter: blur(3px);
	}
	/* 帯の下地を薄くしたぶん、名前と数値は縁取りで背景から浮かせる。 */
	.card.has-art .card-name,
	.card.has-art .card-foot {
		text-shadow: 0 1px 3px var(--card-face);
	}

	.card-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.3rem;
		padding-block-end: 0.3rem;
		border-block-end: 1px solid var(--card-rarity-n);
	}
	.card-name {
		margin: 0;
		font-size: 8cqi;
		line-height: 1.2;
		font-weight: 700;
		letter-spacing: -0.01em;
	}
	.card-attr {
		font-size: 9cqi;
		line-height: 1;
		color: var(--card-attr-light);
	}
	.card-attr.attribute-glow {
		position: relative;
		isolation: isolate;
		filter: drop-shadow(0 0 3px currentColor);
	}
	.card-attr.attribute-glow::before {
		content: '';
		position: absolute;
		inset: -0.28em;
		z-index: -1;
		border-radius: 50%;
		background: radial-gradient(circle, currentColor, transparent 70%);
		box-shadow: 0 0 0.6em currentColor;
		opacity: 0.2;
		pointer-events: none;
		animation: attribute-pulse 2.8s ease-in-out infinite;
	}
	@keyframes attribute-pulse {
		0%,
		50%,
		100% {
			opacity: 0.15;
			transform: scale(0.85);
		}
		25%,
		75% {
			opacity: 0.65;
			transform: scale(1.12);
		}
	}
	.card-meta {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.35rem;
		font-size: 6cqi;
		color: var(--card-ink-muted);
	}
	/* 種族名が長いときはこちらを削る（レアリティ表記は省略させない）。 */
	.card-race {
		flex: 0 1 auto;
		min-inline-size: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
	/*
	 * レアリティ表記。枠のデザインと同じ色にして、文字と枠の対応が一目で付くようにする。
	 * "All-Affirmation Rare" が最長なので、狭い升目では折り返させる（省略はしない）。
	 */
	.card-rarity {
		flex: 0 1 auto;
		font-size: 0.85em;
		font-weight: 700;
		line-height: 1.25;
		letter-spacing: 0.02em;
		text-align: end;
		text-wrap: balance;
		color: var(--card-rarity-n);
	}
	.card-text {
		flex: 1;
		margin: 0;
		padding: 0.45rem 0.5rem;
		border-radius: 4px;
		background: var(--card-face-band);
		font-size: 6.2cqi;
		line-height: 1.5;
		overflow: hidden;
	}
	.card-foot {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.3rem;
		padding-block-start: 0.3rem;
		border-block-start: 1px solid var(--card-rarity-n);
		font-size: 6cqi;
		font-variant-numeric: tabular-nums;
	}
	.card-stats b {
		font-size: 0.85em;
		color: var(--card-ink-muted);
	}
	.card-stamp {
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.02em;
		color: var(--card-rarity-n);
	}
	/* 同種を引き直した回数。世界に1枚という建て付けなので枚数ではなく「重ねた回数」。 */
	.card-dupe {
		position: absolute;
		inset-block-start: 0.35rem;
		inset-inline-end: 0.35rem;
		padding: 0.05em 0.4em;
		border-radius: var(--radius-pill);
		/* 面はテーマによらず白なので、テーマのアクセント面ではなく白地の上の色にする。 */
		background: color-mix(in srgb, var(--accent) 16%, var(--card-face));
		color: color-mix(in srgb, var(--accent) 72%, var(--card-ink));
		font-size: 5.5cqi;
		font-weight: 700;
	}

	/* --- 属性ごとのアイコン色 --- */
	.attr-light .card-attr {
		color: var(--card-attr-light);
	}
	.attr-dark .card-attr {
		color: var(--card-attr-dark);
	}
	.attr-fire .card-attr {
		color: var(--card-attr-fire);
	}
	.attr-water .card-attr {
		color: var(--card-attr-water);
	}
	.attr-wind .card-attr {
		color: var(--card-attr-wind);
	}
	.attr-earth .card-attr {
		color: var(--card-attr-earth);
	}

	/* --- レアリティ演出。N は無地、上がるほど枠が主張する --- */
	.rarity-r {
		border-color: var(--card-rarity-r);
	}
	.rarity-r .card-stamp,
	.rarity-r .card-rarity {
		color: var(--card-rarity-r);
	}
	.rarity-r .card-head,
	.rarity-r .card-foot {
		border-color: var(--card-rarity-r);
	}

	.rarity-sr {
		border-color: var(--card-rarity-sr);
		box-shadow:
			0 0 0 1px var(--card-rarity-sr) inset,
			var(--shadow-card);
	}
	.rarity-sr .card-stamp,
	.rarity-sr .card-rarity {
		color: var(--card-rarity-sr);
	}
	.rarity-sr .card-head,
	.rarity-sr .card-foot {
		border-color: var(--card-rarity-sr);
	}

	/*
	 * UR / AAR は箔押し。border-image は角丸に追従しないので、2枚重ねの background で
	 * 枠だけグラデーションにする（padding-box に本体色、border-box に箔）。
	 * container-type がスタッキングコンテキストを作るので、疑似要素を z-index:-1 で
	 * 敷く方法は使えない。
	 */
	.rarity-ur,
	.rarity-aar {
		border-color: transparent;
		background-origin: border-box;
		background-clip: padding-box, border-box;
	}
	.rarity-ur {
		background-image: linear-gradient(var(--card-face), var(--card-face)), var(--card-foil-ur);
		background-size:
			auto,
			300% 300%;
		box-shadow:
			0 0 14px -4px var(--card-rarity-ur),
			var(--shadow-card);
	}
	.rarity-aar {
		background-image: linear-gradient(var(--card-face), var(--card-face)), var(--card-foil-aar);
		background-size:
			auto,
			400% 400%;
		animation: card-foil 6s linear infinite;
		box-shadow:
			0 0 22px -4px var(--card-rarity-aar),
			var(--shadow-pop);
	}
	.rarity-ur .card-stamp,
	.rarity-ur .card-rarity {
		color: var(--card-rarity-ur);
	}
	.rarity-aar .card-stamp,
	.rarity-aar .card-rarity {
		color: var(--card-rarity-aar);
	}
	.rarity-ur .card-head,
	.rarity-ur .card-foot {
		border-color: var(--card-rarity-ur);
	}
	.rarity-aar .card-head,
	.rarity-aar .card-foot {
		border-color: var(--card-rarity-aar);
	}

	@keyframes card-foil {
		0% {
			background-position:
				0 0,
				0% 50%;
		}
		50% {
			background-position:
				0 0,
				100% 50%;
		}
		100% {
			background-position:
				0 0,
				0% 50%;
		}
	}

	/* --- 未所持 --- */
	.card.locked {
		border-style: dashed;
		border-color: var(--card-locked);
		background: var(--bg-inset);
		background-image: none;
		box-shadow: none;
		animation: none;
	}
	.card-silhouette {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
	}
	.card-qmark {
		font-size: 26cqi;
		font-weight: 700;
		line-height: 1;
		color: var(--card-locked);
	}
	.card.locked .card-stamp {
		color: var(--card-locked);
		font-size: 6cqi;
	}

	/* --- 詳細モーダルの1枚（CARD-16）。一覧・手札・ニュース・ゼンカツでは付かない --- */
	.card.detail {
		--rarity-ink: var(--card-rarity-n);
		--detail-ink: var(--rarity-ink);
		--plate-line: color-mix(in srgb, var(--attr-ink) 30%, #8a6a22);
		/* トレカの枠に倣った金の縁。UR・AAR はレア度の箔の縁を優先する。 */
		--detail-rim: linear-gradient(
			135deg,
			#8a6420,
			#f3d27a 18%,
			#b8892c 34%,
			#fff0bf 50%,
			#a77a24 66%,
			#e9c46a 84%,
			#7d5a1c
		);
		/*
		 * 縁の色。名前の札と効果欄の外側を属性の色で塗る。白い紙の面の上に淡く刷る程度にとどめ、
		 * 縁の上の文字（レア度の表記）も読める濃さを保つ。
		 */
		--detail-frame: linear-gradient(
			165deg,
			color-mix(in srgb, var(--attr-ink) 30%, #fff),
			color-mix(in srgb, var(--attr-ink) 14%, #fff) 48%,
			color-mix(in srgb, var(--attr-ink) 30%, #fff)
		);
		gap: 0.35rem;
		padding: 0.7rem 0.75rem 0.65rem;
		border: 3px solid transparent;
		background-image: var(--detail-frame), var(--detail-rim);
		background-origin: border-box;
		background-clip: padding-box, border-box;
		background-size: auto;
		box-shadow:
			inset 0 0 0 1px rgb(255 240 190 / 0.9),
			inset 0 0 0 2px color-mix(in srgb, #8a6a22 45%, transparent),
			var(--shadow-card);
	}
	.card.detail.rarity-ur {
		background-image: var(--detail-frame), var(--card-foil-ur);
		background-size:
			auto,
			300% 300%;
	}
	.card.detail.rarity-aar {
		background-image: var(--detail-frame), var(--card-foil-aar);
		background-size:
			auto,
			400% 400%;
	}
	.card.detail.rarity-r {
		--rarity-ink: var(--card-rarity-r);
	}
	.card.detail.rarity-sr {
		--rarity-ink: var(--card-rarity-sr);
	}
	.card.detail.rarity-ur {
		--rarity-ink: var(--card-rarity-ur);
	}
	.card.detail.rarity-aar {
		--rarity-ink: var(--card-rarity-aar);
	}
	.card.detail.attr-light {
		--attr-ink: var(--card-attr-light);
	}
	.card.detail.attr-dark {
		--attr-ink: var(--card-attr-dark);
	}
	.card.detail.attr-fire {
		--attr-ink: var(--card-attr-fire);
	}
	.card.detail.attr-water {
		--attr-ink: var(--card-attr-water);
	}
	.card.detail.attr-wind {
		--attr-ink: var(--card-attr-wind);
	}
	.card.detail.attr-earth {
		--attr-ink: var(--card-attr-earth);
	}
	.card.detail[data-drawn-tier] {
		--detail-ink: var(--tier-line);
		--plate-line: var(--tier-line);
	}
	/*
	 * 縁の地紋。細い斜線で刷りの質感を出す。
	 * container-type がスタッキングコンテキストを作るので、z-index:-1 ではなく 0 に敷き、
	 * ほかの子を 1 に上げる。
	 */
	.detail-pattern {
		position: absolute;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		background: repeating-linear-gradient(
			135deg,
			transparent 0 6px,
			color-mix(in srgb, var(--detail-ink) 14%, transparent) 6px 6.6px
		);
	}
	.card.detail > :not(.detail-pattern) {
		position: relative;
		z-index: 1;
	}
	/* 名前の札。金の細い外枠と内側の白い線で、縁から一段浮いた板に見せる。 */
	.name-plate {
		align-items: center;
		padding: 0.3rem 0.35rem 0.3rem 0.5rem;
		border: 1px solid var(--plate-line);
		border-radius: 3px;
		background: var(--card-face);
		box-shadow:
			0 0 0 1px color-mix(in srgb, #e9c46a 70%, transparent),
			inset 0 0 0 1px rgb(255 255 255 / 0.9),
			inset 0 -2px 0 color-mix(in srgb, var(--plate-line) 25%, transparent),
			0 1px 0 rgb(0 0 0 / 0.08);
	}
	.name-plate .card-name {
		position: relative;
		flex: 1;
		min-inline-size: 0;
	}
	.name-fill {
		position: relative;
	}
	/* 絵のあるカードの名前の白い影は、字の塗り（background-clip:text）の上に乗ってしまう。 */
	.card.detail .card-name {
		text-shadow: none;
	}
	/* 右上の属性の丸印。属性の色の玉に、属性の字（英語ではアイコン）を白く抜く。 */
	.attr-seal {
		display: inline-grid;
		flex-shrink: 0;
		place-items: center;
		inline-size: 9.5cqi;
		aspect-ratio: 1;
		border: 1.5px solid #f3d27a;
		border-radius: 50%;
		background: radial-gradient(
			circle at 35% 30%,
			color-mix(in srgb, var(--attr-ink) 55%, #fff),
			var(--attr-ink) 55%,
			color-mix(in srgb, var(--attr-ink) 70%, #000)
		);
		box-shadow:
			0 0 0 1px color-mix(in srgb, #7d5a1c 70%, transparent),
			inset 0 -1px 2px rgb(0 0 0 / 0.3);
		color: #fff;
		font-size: 5.2cqi;
		font-weight: 800;
		line-height: 1;
		text-shadow: 0 1px 1px rgb(0 0 0 / 0.45);
	}
	/* 名前の下の段。左にレア度の印と表記、右にトレカのレベルの星に当たる印の列を置く。 */
	.level-row {
		align-items: center;
		gap: 0.35rem;
		padding-inline: 0.2rem;
	}
	.level-row .card-rarity {
		color: color-mix(in srgb, var(--rarity-ink) 72%, var(--card-ink));
		white-space: nowrap;
	}
	.level-marks {
		display: inline-flex;
		gap: 0.6cqi;
		margin-inline-start: auto;
	}
	.level-mark {
		position: relative;
		inline-size: 5.4cqi;
		aspect-ratio: 1;
		border: 1px solid #8a3d10;
		border-radius: 50%;
		background: radial-gradient(circle at 35% 30%, #ffd27a, #e0722a 55%, #a3400f);
		box-shadow: 0 1px 0 rgb(0 0 0 / 0.15);
	}
	.level-mark::before {
		content: '';
		position: absolute;
		inset: 16%;
		background: #fff3c4;
		clip-path: polygon(
			50% 0%,
			61% 35%,
			98% 35%,
			68% 57%,
			79% 91%,
			50% 70%,
			21% 91%,
			32% 57%,
			2% 35%,
			39% 35%
		);
	}
	.rarity-seal {
		display: inline-grid;
		place-items: center;
		min-inline-size: 2.1em;
		block-size: 2.1em;
		padding-inline: 0.25em;
		border: 1px solid var(--rarity-ink);
		border-radius: var(--radius-pill);
		background: color-mix(in srgb, var(--rarity-ink) 14%, var(--card-face));
		color: color-mix(in srgb, var(--rarity-ink) 70%, var(--card-ink));
		font-size: 0.78em;
		font-weight: 800;
		line-height: 1;
	}
	/*
	 * 絵の窓。トレカのイラスト枠に倣い、金の面取りの枠の内側に影を落とす。
	 * 絵のあるカードは絵をここに収め、無いカードは属性の印と飾り紋を置く。
	 */
	.art-window {
		position: relative;
		display: grid;
		flex: 1 1 0;
		place-items: center;
		min-block-size: 0;
		overflow: hidden;
		border: 2px solid;
		border-color: #f0d68e #8a6a22 #8a6a22 #f0d68e;
		border-radius: 2px;
		background:
			repeating-radial-gradient(
				circle at 50% 50%,
				transparent 0 2.4cqi,
				color-mix(in srgb, var(--attr-ink) 18%, transparent) 2.4cqi 2.7cqi
			),
			radial-gradient(
				circle at 50% 45%,
				color-mix(in srgb, var(--attr-ink) 10%, #fff),
				color-mix(in srgb, var(--attr-ink) 32%, #fff)
			);
	}
	.art-window::after {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: none;
		box-shadow:
			inset 0 2px 6px rgb(0 0 0 / 0.38),
			inset 0 0 0 1px rgb(0 0 0 / 0.22);
	}
	.window-art {
		position: absolute;
		inset: 0;
		inline-size: 100%;
		block-size: 100%;
		object-fit: cover;
		object-position: var(--card-art-position);
	}
	.window-art.line-art {
		filter: var(--card-line-art-filter);
	}
	.window-icon {
		position: relative;
		font-size: 22cqi;
		line-height: 1;
		filter: drop-shadow(0 2px 3px rgb(0 0 0 / 0.25));
	}
	/* 窓の飾り紋（ロゼット）。属性の印の後ろに敷く。 */
	.detail-rosette {
		position: absolute;
		inline-size: 62cqi;
		aspect-ratio: 1;
		border-radius: 50%;
		background:
			repeating-radial-gradient(
				circle,
				transparent 0 3.2cqi,
				color-mix(in srgb, var(--detail-ink) 40%, transparent) 3.2cqi 3.5cqi
			),
			repeating-conic-gradient(
				color-mix(in srgb, var(--detail-ink) 35%, transparent) 0 1deg,
				transparent 1deg 7.5deg
			);
		mask-image: radial-gradient(circle, #000 35%, transparent 70%);
		opacity: 0.55;
		pointer-events: none;
	}
	/* 下の効果欄。上に種族、罫線の下に左の番号と右の攻守を置く。 */
	.effect-box {
		position: relative;
		display: flex;
		flex: 0 0 auto;
		flex-direction: column;
		gap: 0.2rem;
		padding: 0.4rem 0.55rem 0.3rem;
		border: 1px solid var(--plate-line);
		border-radius: 3px;
		background: var(--card-face);
		box-shadow:
			0 0 0 1px color-mix(in srgb, #e9c46a 70%, transparent),
			inset 0 0 0 1px rgb(255 255 255 / 0.9);
	}
	.card.detail.has-art .effect-box {
		margin-block-start: 0;
		background: var(--card-face);
		backdrop-filter: none;
	}
	.effect-race {
		font-size: 5.2cqi;
		font-weight: 700;
		color: var(--card-ink);
	}
	.effect-box .card-text-body {
		margin: 0;
		font-size: 5.6cqi;
		line-height: 1.5;
	}
	.effect-stats {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5em;
		padding-block-start: 0.2rem;
		border-block-start: 1px solid color-mix(in srgb, var(--card-ink) 55%, transparent);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.effect-stats .card-stamp {
		font-size: 4.2cqi;
	}
	.effect-numbers {
		display: inline-flex;
		gap: 0.15em;
		font-size: 5.6cqi;
		font-weight: 700;
	}
	.effect-numbers b {
		font-weight: 800;
	}
	.effect-numbers b:nth-of-type(2) {
		margin-inline-start: 0.6em;
	}
	.card.detail .card-foot {
		align-items: center;
		padding-block-start: 0;
		border-block-start: 0;
	}
	.card-record {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		font-size: 4.2cqi;
		white-space: nowrap;
		color: var(--card-ink-muted);
		font-variant-numeric: tabular-nums;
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

	/*
	 * 累計枚数による色（CARD-17）。レア度の光は枠とカード全体にかかるので、こちらは名前の文字と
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
	.card.detail[data-drawn-tier] .rarity-seal {
		border-color: var(--tier-line);
	}
	/* 印は小さいので、縦縞の箔を地に敷く（字は濃い色のまま）。 */
	.card.detail[data-drawn-tier='prism'] .rarity-seal {
		background: var(--tier-stripes);
		color: var(--tier-ink);
		text-shadow:
			0 0 2px white,
			0 0 2px white;
	}
	/* 詳細では名前の札と効果欄の縁を、銀の二重線にする。 */
	.card.detail[data-drawn-tier='prism'] .name-plate,
	.card.detail[data-drawn-tier='prism'] .effect-box {
		border-image: none;
		border-color: #8f9eac;
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.95),
			inset 0 0 0 2px #c3ccd5;
	}
	.card.detail[data-drawn-tier='prism'] .effect-stats {
		border-block-start: 1.5px solid transparent;
		border-image: var(--tier-rule) 1;
	}
	@media (prefers-reduced-motion: reduce) {
		.card-attr.attribute-glow::before {
			animation: none;
			opacity: 0.4;
		}
		.rarity-aar {
			animation: none;
		}
	}
</style>
