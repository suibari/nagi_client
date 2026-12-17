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
	{#if showDetail && !art}
		<div class="detail-pattern" aria-hidden="true"></div>
	{/if}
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
	{/if}
	{#if revealed}
		<header class="card-head">
			<h3 class="card-name">{name}</h3>
			{#if showDetail}
				<span class="card-attr-label" aria-hidden="true">{attributeLabel}</span>
			{/if}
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
		<p class="card-text">
			{#if showDetail && !art}<span class="detail-rosette" aria-hidden="true"></span>{/if}
			<span class="card-text-body">{text}</span>
		</p>
		<footer class="card-foot">
			{#if showDetail}
				<span class="card-stats">
					<span class="stat-plate"><b>ATK</b>{card.atk}</span>
					<span class="stat-plate"><b>DEF</b>{card.def}</span>
				</span>
				<span class="rarity-seal" aria-hidden="true">{card.rarity}</span>
			{:else}
				<span class="card-stats">
					<b>ATK</b>/{card.atk} <b>DEF</b>/{card.def}
				</span>
			{/if}
			<span class="card-stamp">{code}</span>
		</footer>
		{#if showDetail && hasRecord}
			<p class="card-record">
				{#if firstDate}<span>{m.cardFaceFirst()} {firstDate}</span>{/if}
				{#if card.drawnTotal !== undefined}
					<span>{m.cardFaceDrawn({ total: card.drawnTotal })}</span>
					<span
						class="tier-ladder"
						role="img"
						aria-label={tier ? m.cardFaceTier({ tier: TIER_LABEL[tier]() }) : m.cardFaceTierNone()}
					>
						{#each DRAWN_TIERS as step, i (step)}
							<i class="tier-step tier-{step}" class:on={i <= reachedTier}></i>
						{/each}
					</span>
				{/if}
			</p>
		{/if}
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
	.card.detail[data-drawn-tier] {
		--detail-ink: var(--tier-line);
	}
	/*
	 * 地紋。右上の属性の印を中心にした細い同心円と斜線で、空いた面に刷りの質感を出す。
	 * container-type がスタッキングコンテキストを作るので、z-index:-1 ではなく 0 に敷き、
	 * ほかの子を 1 に上げる。
	 */
	.detail-pattern {
		position: absolute;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		background:
			repeating-radial-gradient(
				circle at 88% 8%,
				transparent 0 5px,
				color-mix(in srgb, var(--detail-ink) 30%, transparent) 5px 5.6px
			),
			repeating-linear-gradient(
				135deg,
				transparent 0 6px,
				color-mix(in srgb, var(--detail-ink) 18%, transparent) 6px 6.6px
			);
		mask-image: radial-gradient(ellipse 85% 70% at 70% 30%, #000 20%, transparent 85%);
	}
	.card.detail:not(.has-art) > :not(.detail-pattern) {
		position: relative;
		z-index: 1;
	}
	.card.detail:not(.has-art) .card-text {
		background: color-mix(in srgb, var(--card-face-band) 70%, transparent);
	}
	.card-text {
		position: relative;
	}
	.card-text-body {
		position: relative;
	}
	/* フレーバー欄の右下の飾り紋（ロゼット）。文字の下に敷き、短いフレーバーでも欄を空けない。 */
	.detail-rosette {
		position: absolute;
		inset-block-end: -14cqi;
		inset-inline-end: -12cqi;
		inline-size: 64cqi;
		aspect-ratio: 1;
		border-radius: 50%;
		background:
			repeating-radial-gradient(
				circle,
				transparent 0 3.2cqi,
				color-mix(in srgb, var(--detail-ink) 45%, transparent) 3.2cqi 3.5cqi
			),
			repeating-conic-gradient(
				color-mix(in srgb, var(--detail-ink) 40%, transparent) 0 1deg,
				transparent 1deg 7.5deg
			);
		mask-image: radial-gradient(circle, #000 35%, transparent 70%);
		opacity: 0.7;
		pointer-events: none;
	}
	.card-attr-label {
		margin-inline-start: auto;
		align-self: center;
		padding: 0.1em 0.5em;
		border: 1px solid currentColor;
		border-radius: var(--radius-pill);
		font-size: 4.6cqi;
		font-weight: 700;
		line-height: 1.3;
		white-space: nowrap;
	}
	.attr-light .card-attr-label {
		color: var(--card-attr-light);
	}
	.attr-dark .card-attr-label {
		color: var(--card-attr-dark);
	}
	.attr-fire .card-attr-label {
		color: var(--card-attr-fire);
	}
	.attr-water .card-attr-label {
		color: var(--card-attr-water);
	}
	.attr-wind .card-attr-label {
		color: var(--card-attr-wind);
	}
	.attr-earth .card-attr-label {
		color: var(--card-attr-earth);
	}
	.card.detail .card-foot {
		align-items: center;
	}
	.card.detail .card-stamp {
		white-space: nowrap;
	}
	.card.detail .card-stats {
		display: inline-flex;
		gap: 0.3em;
	}
	.stat-plate {
		display: inline-flex;
		align-items: baseline;
		gap: 0.25em;
		padding: 0.1em 0.4em;
		border: 1px solid color-mix(in srgb, var(--rarity-ink) 70%, transparent);
		border-radius: 3px;
		background: var(--card-face);
		font-weight: 700;
	}
	/* レア度の印。表記（Super Rare など）は残し、足元に丸い印を足す。 */
	.rarity-seal {
		display: inline-grid;
		place-items: center;
		min-inline-size: 2.3em;
		block-size: 2.3em;
		padding-inline: 0.25em;
		border: 1px solid var(--rarity-ink);
		border-radius: var(--radius-pill);
		background: color-mix(in srgb, var(--rarity-ink) 14%, var(--card-face));
		color: color-mix(in srgb, var(--rarity-ink) 70%, var(--card-ink));
		font-size: 0.78em;
		font-weight: 800;
		line-height: 1;
	}
	.card-record {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
		margin: 0;
		margin-block-start: -0.15rem;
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
	 * プリズム。虹色にはせず、銀の地に細い縦の光の筋。
	 * 文字は濃い銀の縦縞に、青みと紫みの鋼色の照りがゆっくり横切る（照りも濃い色なので字が消えない）。
	 * 罫線・札・印の縁は、明るい筋まで入れた縦縞の箔にする。
	 */
	.card[data-drawn-tier='prism'],
	.tier-prism {
		--tier-ink: #2f3842;
		--tier-text:
			linear-gradient(
				100deg,
				transparent 38%,
				#3f6f96 46%,
				#4a5f8a 50%,
				#5d4f8c 54%,
				transparent 62%
			),
			repeating-linear-gradient(
				90deg,
				#2f3842 0 1.4px,
				#56616d 1.4px 2.2px,
				#9aa6b2 2.2px 2.8px,
				#3c4651 2.8px 4.4px,
				#66717d 4.4px 5px,
				#8f9ba7 5px 5.5px,
				#2f3842 5.5px 7px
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
	.card[data-drawn-tier] .card-name {
		background: var(--tier-text);
		background-size:
			250% 100%,
			auto;
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
		-webkit-text-stroke: 0.35px var(--tier-ink);
	}
	.card[data-drawn-tier='prism'] .card-name {
		animation: tier-sheen 6s ease-in-out infinite;
	}
	.card[data-drawn-tier] .card-attr {
		filter: drop-shadow(0 0 1.5px var(--tier-line));
	}
	/* 罫線・フレーバー欄の縁・札・印の縁を、段階の色にする。 */
	.card[data-drawn-tier] .card-head,
	.card[data-drawn-tier] .card-foot {
		border-color: var(--tier-line);
	}
	.card[data-drawn-tier] .card-text {
		box-shadow: inset 0 0 0 1px var(--tier-line);
	}
	.card.detail[data-drawn-tier] .stat-plate,
	.card.detail[data-drawn-tier] .rarity-seal {
		border-color: var(--tier-line);
	}
	/*
	 * プリズムの線は縦縞の箔にする。border-image は角丸に従わないので、罫線とフレーバー欄の縁
	 * （角が目立たない所）にだけ使い、札と印は縁の色だけにする。
	 */
	.card[data-drawn-tier='prism'] .card-head {
		border-block-end: 2px solid transparent;
		border-image: var(--tier-rule) 1;
	}
	.card[data-drawn-tier='prism'] .card-foot {
		border-block-start: 2px solid transparent;
		border-image: var(--tier-rule) 1;
	}
	.card[data-drawn-tier='prism'] .card-text {
		box-shadow:
			inset 0 0 0 1px #8f9eac,
			inset 0 0 0 2px rgb(255 255 255 / 0.9),
			inset 0 0 0 2.5px #c3ccd5;
	}
	/* 印は小さいので、縦縞の箔を地に敷く（字は濃い色のまま）。 */
	.card.detail[data-drawn-tier='prism'] .rarity-seal {
		background: var(--tier-stripes);
		color: var(--tier-ink);
		text-shadow:
			0 0 2px white,
			0 0 2px white;
	}
	.card.detail[data-drawn-tier='prism'] .stat-plate {
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.9);
	}
	@keyframes tier-sheen {
		0% {
			background-position:
				160% 0,
				0 0;
		}
		60%,
		100% {
			background-position:
				-60% 0,
				0 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.card-attr.attribute-glow::before {
			animation: none;
			opacity: 0.4;
		}
		.rarity-aar {
			animation: none;
		}
		.card[data-drawn-tier='prism'] .card-name {
			animation: none;
		}
	}
</style>
