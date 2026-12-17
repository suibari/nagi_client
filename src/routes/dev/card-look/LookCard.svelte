<script lang="ts">
	import type { CardAttribute, CardRarity, CardView } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { TIER_LABEL, type Look, type LookRecord, type Tier } from './look';

	/*
	 * 詳細モーダル用カードの見栄え案（試作）。AffirmationCard の full 表示を写し、案ごとの差分だけを
	 * 足している。一覧・手札・ニュース・ゼンカツは AffirmationCard のままで、ここは使わない。
	 * 採る案が決まったら AffirmationCard へ移し、このファイルは消す。
	 */
	let {
		card,
		look,
		tier,
		record,
		face = 'front',
	}: {
		card: CardView;
		look: Exclude<Look, 'current'>;
		tier?: Tier;
		record: LookRecord;
		face?: 'front' | 'back';
	} = $props();

	const ATTRIBUTE_ICON: Record<CardAttribute, string> = {
		light: '☀',
		dark: '🌑',
		fire: '🔥',
		water: '💧',
		wind: '🌪',
		earth: '🪨',
	};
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
	const TIERS: Tier[] = ['silver', 'gold', 'red', 'prism'];

	const attributeLabel = $derived(ATTRIBUTE_LABEL[card.attribute]());
	const code = $derived(`v${card.volume}-${String(card.id).padStart(3, '0')}`);
	const reached = $derived(tier ? TIERS.indexOf(tier) : -1);
</script>

{#snippet ladder()}
	<span class="ladder" aria-label={tier ? TIER_LABEL[tier] : 'まだ色はありません'}>
		{#each TIERS as step, i (step)}
			<i class="step step-{step}" class:on={i <= reached} title={TIER_LABEL[step]}></i>
		{/each}
	</span>
{/snippet}

{#snippet nextText()}
	{#if record.next}
		あと{record.next.remaining}枚で{TIER_LABEL[record.next.tier]}になります
	{:else}
		いちばん上の色です
	{/if}
{/snippet}

{#snippet seal()}
	<span class="seal" aria-hidden="true">{card.rarity}</span>
{/snippet}

{#if face === 'back'}
	<!-- B案の裏面。表と同じ紙・同じ枠で、絵柄の代わりに記録を書く。 -->
	<article
		class="card card-paper rarity-{card.rarity.toLowerCase()} look-b back"
		data-tier={tier}
		aria-label="{card.nameJa}の記録"
	>
		<header class="card-head">
			<h3 class="back-title">記録</h3>
			<span class="card-stamp">{code}</span>
		</header>
		<p class="back-name">{card.nameJa}</p>
		<dl class="back-record">
			<div>
				<dt>はじめて引いた日</dt>
				<dd>{record.firstDate}</dd>
			</div>
			<div>
				<dt>引いた枚数</dt>
				<dd>{record.total}枚</dd>
			</div>
			<div class="back-ladder">
				<dt>名前と絵柄の色</dt>
				<dd>
					{@render ladder()}
					<span class="next">{@render nextText()}</span>
				</dd>
			</div>
			<div>
				<dt>属性</dt>
				<dd>
					{ATTRIBUTE_ICON[card.attribute]}
					{attributeLabel}（おすすめ属性が{attributeLabel}の日は追い風になります）
				</dd>
			</div>
			<div>
				<dt>見つけたコンボ</dt>
				<dd>{record.combos.length ? record.combos.join('、') : 'まだありません'}</dd>
			</div>
		</dl>
		<p class="back-note">この面はあなたにだけ見えています。</p>
	</article>
{:else}
	<article
		class="card card-paper rarity-{card.rarity.toLowerCase()} attr-{card.attribute} look-{look}"
		class:tiered={!!tier}
		data-tier={tier}
		aria-label={card.nameJa}
	>
		{#if look === 'c'}
			<div class="c-pattern" aria-hidden="true"></div>
		{/if}
		<header class="card-head">
			<h3 class="card-name">{card.nameJa}</h3>
			{#if look === 'c'}
				<span class="c-attr-label">{attributeLabel}</span>
			{/if}
			<span class="card-attr" title={attributeLabel}>{ATTRIBUTE_ICON[card.attribute]}</span>
		</header>
		<div class="card-meta">
			<span class="card-race">{m.cardRaceBracket({ race: card.raceJa })}</span>
			<span class="card-rarity">{RARITY_LABEL[card.rarity]}</span>
		</div>
		<p class="card-text">
			{#if look === 'b'}
				<span class="b-watermark" aria-hidden="true">{ATTRIBUTE_ICON[card.attribute]}</span>
			{:else if look === 'c'}
				<span class="c-rosette" aria-hidden="true"></span>
			{/if}
			<span class="text-body">{card.textJa}</span>
		</p>
		{#if look === 'a'}
			<dl class="a-record">
				<div>
					<dt>はじめて引いた日</dt>
					<dd>{record.firstDate}</dd>
				</div>
				<div>
					<dt>引いた枚数</dt>
					<dd>{record.total}枚 {@render ladder()}</dd>
				</div>
				<div class="a-next">
					<dd>{@render nextText()}</dd>
				</div>
				<div>
					<dt>見つけたコンボ</dt>
					<dd>{record.combos.length ? record.combos.join('、') : 'まだありません'}</dd>
				</div>
			</dl>
		{/if}
		<footer class="card-foot">
			<span class="card-stats">
				{#if look === 'c'}
					<span class="c-plate"><b>ATK</b>{card.atk}</span>
					<span class="c-plate"><b>DEF</b>{card.def}</span>
				{:else}
					<b>ATK</b>/{card.atk} <b>DEF</b>/{card.def}
				{/if}
			</span>
			{@render seal()}
			<span class="card-stamp">{code}</span>
		</footer>
		{#if look === 'c'}
			<p class="c-serial">
				<span>はじめて {record.firstDate}</span>
				<span>引いた枚数 {record.total}</span>
				{@render ladder()}
			</p>
		{/if}
	</article>
{/if}

<style>
	/* ---- AffirmationCard（size=full）から写した土台 ---- */
	.card {
		position: relative;
		display: flex;
		flex-direction: column;
		text-align: start;
		gap: 0.4rem;
		inline-size: min(100%, 300px);
		padding: 0.8rem 0.85rem 0.7rem;
		aspect-ratio: 59 / 86;
		border: 2px solid var(--card-rarity-n);
		border-radius: var(--radius-s);
		background: var(--card-face);
		color: var(--card-ink);
		box-shadow: var(--shadow-card);
		container-type: inline-size;
		overflow: hidden;
		--rarity: var(--card-rarity-n);
	}
	.card-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.3rem;
		padding-block-end: 0.3rem;
		border-block-end: 1px solid var(--rarity);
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
	}
	.card-meta {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.35rem;
		font-size: 6cqi;
		color: var(--card-ink-muted);
	}
	.card-race {
		font-weight: 600;
		white-space: nowrap;
	}
	.card-rarity {
		font-size: 0.85em;
		font-weight: 700;
		letter-spacing: 0.02em;
		color: var(--rarity);
	}
	.card-text {
		position: relative;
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
		align-items: center;
		justify-content: space-between;
		gap: 0.3rem;
		padding-block-start: 0.3rem;
		border-block-start: 1px solid var(--rarity);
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
		color: var(--rarity);
	}
	.rarity-r {
		--rarity: var(--card-rarity-r);
		border-color: var(--card-rarity-r);
	}
	.rarity-sr {
		--rarity: var(--card-rarity-sr);
		border-color: var(--card-rarity-sr);
		box-shadow:
			0 0 0 1px var(--card-rarity-sr) inset,
			var(--shadow-card);
	}
	.rarity-ur,
	.rarity-aar {
		border-color: transparent;
		background-origin: border-box;
		background-clip: padding-box, border-box;
	}
	.rarity-ur {
		--rarity: var(--card-rarity-ur);
		background-image: linear-gradient(var(--card-face), var(--card-face)), var(--card-foil-ur);
		background-size:
			auto,
			300% 300%;
	}
	.rarity-aar {
		--rarity: var(--card-rarity-aar);
		background-image: linear-gradient(var(--card-face), var(--card-face)), var(--card-foil-aar);
		background-size:
			auto,
			400% 400%;
	}
	.attr-light {
		--attr: var(--card-attr-light);
	}
	.attr-dark {
		--attr: var(--card-attr-dark);
	}
	.attr-fire {
		--attr: var(--card-attr-fire);
	}
	.attr-water {
		--attr: var(--card-attr-water);
	}
	.attr-wind {
		--attr: var(--card-attr-wind);
	}
	.attr-earth {
		--attr: var(--card-attr-earth);
	}
	.card-attr,
	.c-attr-label {
		color: var(--attr);
	}

	/* ---- 3案に共通：累計の色（#426 の銀・金・赤を白い面向けに暗くし、プリズムを赤金の縦縞に替える） ---- */
	.card[data-tier='silver'],
	.step-silver {
		--tier-foil: linear-gradient(100deg, #4b5560, #a9b3bd 40%, #5a6470 56%, #9aa5b0 80%, #4b5560);
		--tier-line: #8e99a4;
	}
	.card[data-tier='gold'],
	.step-gold {
		--tier-foil: linear-gradient(100deg, #83560a, #e7b52c 36%, #94640f 54%, #f2c94f 76%, #83560a);
		--tier-line: #c9962a;
	}
	.card[data-tier='red'],
	.step-red {
		--tier-foil: linear-gradient(100deg, #760d1e, #dc3a50 38%, #981427 56%, #ef6b7d 78%, #760d1e);
		--tier-line: #cc3a4e;
	}
	/*
	 * プリズム。虹ではなく、赤と金の細い縦の筋に光の帯が横切る箔。
	 * 1層目が流れる光、2層目が縦の筋。
	 */
	.card[data-tier='prism'],
	.step-prism {
		--tier-stripes: repeating-linear-gradient(
			90deg,
			#8a0f22 0 1.4px,
			#d6a23a 1.4px 2.2px,
			#a3162b 2.2px 3.4px,
			#f0c25a 3.4px 4px,
			#6e0a18 4px 5.2px
		);
		--tier-foil:
			linear-gradient(100deg, transparent 40%, rgb(246 183 60 / 0.85) 50%, transparent 60%),
			var(--tier-stripes);
		--tier-line: #c9473a;
	}
	.card.tiered .card-name {
		background: var(--tier-foil);
		background-size:
			250% 100%,
			auto;
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
		filter: drop-shadow(0 0.5px 0 rgb(0 0 0 / 0.35));
	}
	.card[data-tier='prism'] .card-name {
		animation: tier-sheen 4.5s ease-in-out infinite;
	}
	.card.tiered .card-attr {
		filter: drop-shadow(0 0 1.5px var(--tier-line)) drop-shadow(0 0 3px var(--tier-line));
	}
	.card.tiered .card-text {
		box-shadow: inset 0 0 0 1px var(--tier-line);
	}
	/* プリズムだけ、フレーバー欄の縁も縦の筋にする（border-image は角丸に従わないので角は四角）。 */
	.card[data-tier='prism'] .card-text {
		box-shadow: none;
		border: 1.5px solid transparent;
		border-image: var(--tier-stripes) 1;
	}
	.card[data-tier='prism'] .card-name {
		filter: drop-shadow(0 0.5px 0 rgb(60 0 10 / 0.45)) drop-shadow(0 0 2px rgb(240 180 80 / 0.6));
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

	/* レア度の印。表記（Super Rare）は残し、足元に丸い印を足す。 */
	.seal {
		display: inline-grid;
		place-items: center;
		min-inline-size: 2.3em;
		block-size: 2.3em;
		padding-inline: 0.25em;
		border: 1px solid var(--rarity);
		border-radius: 999px;
		background: color-mix(in srgb, var(--rarity) 14%, var(--card-face));
		color: color-mix(in srgb, var(--rarity) 70%, var(--card-ink));
		font-size: 0.78em;
		font-weight: 800;
		letter-spacing: 0.02em;
		line-height: 1;
	}

	/* 4段の色の目盛り。届いた段だけ塗る。 */
	.ladder {
		display: inline-flex;
		gap: 0.25em;
		vertical-align: middle;
	}
	.step {
		inline-size: 1.6em;
		block-size: 0.7em;
		border-radius: 2px;
		border: 1px solid color-mix(in srgb, var(--tier-line) 70%, transparent);
		background: transparent;
	}
	.step.on {
		background: var(--tier-foil);
		background-size: cover;
		border-color: transparent;
	}

	/* ---- A案：表に記録欄 ---- */
	.look-a .card-text {
		flex: 0 0 auto;
	}
	.a-record {
		flex: 1;
		display: grid;
		align-content: space-evenly;
		margin: 0;
		font-size: 5.8cqi;
	}
	.a-record > div {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.4rem;
		padding-block: 0.18rem;
		border-block-end: 1px dotted color-mix(in srgb, var(--rarity) 55%, transparent);
	}
	.a-record dt {
		color: var(--card-ink-muted);
		font-weight: 600;
	}
	.a-record dd {
		margin: 0;
		font-weight: 700;
		text-align: end;
		font-variant-numeric: tabular-nums;
	}
	.a-record .a-next {
		justify-content: flex-end;
		border: 0;
		padding-block-start: 0;
	}
	.a-record .a-next dd {
		font-size: 0.92em;
		font-weight: 600;
		color: var(--card-ink-muted);
	}

	/* ---- B案：表は文字で余白を埋め、裏に記録 ---- */
	.look-b .card-text {
		display: grid;
		place-items: center;
		padding: 0.8rem 0.9rem;
		font-size: 7cqi;
		line-height: 1.75;
		text-align: center;
	}
	.look-b .card-text::before,
	.look-b .card-text::after {
		position: absolute;
		font-family: Georgia, 'Times New Roman', serif;
		font-size: 22cqi;
		line-height: 1;
		color: color-mix(in srgb, var(--tier-line, var(--rarity)) 45%, transparent);
	}
	.look-b .card-text::before {
		content: '“';
		inset-block-start: 0.05em;
		inset-inline-start: 0.12em;
	}
	.look-b .card-text::after {
		content: '”';
		inset-block-end: -0.35em;
		inset-inline-end: 0.12em;
	}
	.b-watermark {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		font-size: 52cqi;
		opacity: 0.08;
		filter: grayscale(1);
	}
	.text-body {
		position: relative;
	}
	.back {
		gap: 0.5rem;
	}
	.back-title {
		margin: 0;
		font-size: 7.5cqi;
		font-weight: 800;
		letter-spacing: 0.2em;
		color: var(--rarity);
	}
	.back-name {
		margin: 0;
		font-size: 6.4cqi;
		font-weight: 700;
	}
	.back-record {
		flex: 1;
		display: grid;
		align-content: start;
		gap: 0.15rem;
		margin: 0;
		padding: 0.45rem 0.55rem;
		border-radius: 4px;
		background: var(--card-face-band);
		font-size: 5.3cqi;
		line-height: 1.45;
	}
	.back-record > div {
		padding-block: 0.25rem;
		border-block-end: 1px dotted color-mix(in srgb, var(--rarity) 55%, transparent);
	}
	.back-record > div:last-child {
		border: 0;
	}
	.back-record dt {
		color: var(--card-ink-muted);
		font-size: 0.9em;
		font-weight: 600;
	}
	.back-record dd {
		margin: 0;
		font-weight: 700;
	}
	.back-ladder dd {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.2rem 0.5rem;
	}
	.back-ladder .ladder {
		font-size: 1.25em;
	}
	.back-ladder .next {
		font-size: 0.9em;
		font-weight: 600;
		color: var(--card-ink-muted);
	}
	.back-note {
		margin: 0;
		font-size: 4.8cqi;
		color: var(--card-ink-muted);
		text-align: center;
	}

	/* ---- C案：トレカの細部で密度を上げる ---- */
	/*
	 * 紙幣やトレカの地紋。属性の印を中心にした細い同心円と斜線で、余白に「刷った面」の質感を出す。
	 * 色は累計の色（無ければレア度の色）。プリズムでは縦の筋がそのまま地紋になる。
	 */
	.c-pattern {
		position: absolute;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		--c-ink: var(--tier-line, var(--rarity));
		background:
			repeating-radial-gradient(
				circle at 88% 8%,
				transparent 0 5px,
				color-mix(in srgb, var(--c-ink) 30%, transparent) 5px 5.6px
			),
			repeating-linear-gradient(
				135deg,
				transparent 0 6px,
				color-mix(in srgb, var(--c-ink) 18%, transparent) 6px 6.6px
			);
		mask-image: radial-gradient(ellipse 85% 70% at 70% 30%, #000 20%, transparent 85%);
	}
	.card[data-tier='prism'] .c-pattern {
		background: var(--tier-stripes);
		opacity: 0.08;
		mask-image: none;
	}
	/*
	 * フレーバー欄の右下に、属性の色で刷った飾り紋（ロゼット）を置く。文字の下に敷くので、
	 * 短いフレーバーのカードでも欄が空いて見えない。
	 */
	.c-rosette {
		position: absolute;
		inset-block-end: -14cqi;
		inset-inline-end: -12cqi;
		inline-size: 64cqi;
		aspect-ratio: 1;
		border-radius: 50%;
		--c-ink: var(--tier-line, var(--rarity));
		background:
			repeating-radial-gradient(
				circle,
				transparent 0 3.2cqi,
				color-mix(in srgb, var(--c-ink) 45%, transparent) 3.2cqi 3.5cqi
			),
			repeating-conic-gradient(
				color-mix(in srgb, var(--c-ink) 40%, transparent) 0 1deg,
				transparent 1deg 7.5deg
			);
		mask-image: radial-gradient(circle, #000 35%, transparent 70%);
		opacity: 0.7;
		pointer-events: none;
	}
	.card[data-tier='prism'] .c-rosette {
		opacity: 0.7;
	}
	.look-c > :not(.c-pattern) {
		position: relative;
		z-index: 1;
	}
	.look-c .card-text {
		background: color-mix(in srgb, var(--card-face-band) 70%, transparent);
	}
	.c-attr-label {
		margin-inline-start: auto;
		align-self: center;
		padding: 0.1em 0.5em;
		border: 1px solid currentColor;
		border-radius: 999px;
		font-size: 4.6cqi;
		font-weight: 700;
	}
	.look-c .card-stats {
		display: inline-flex;
		gap: 0.3em;
	}
	.c-plate {
		display: inline-flex;
		align-items: baseline;
		gap: 0.25em;
		padding: 0.1em 0.4em;
		border: 1px solid color-mix(in srgb, var(--rarity) 70%, transparent);
		border-radius: 3px;
		background: var(--card-face);
		font-weight: 700;
	}
	.c-serial {
		white-space: nowrap;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
		margin: 0;
		margin-block-start: -0.15rem;
		font-size: 4.4cqi;
		letter-spacing: 0.02em;
		color: var(--card-ink-muted);
		font-variant-numeric: tabular-nums;
	}

	@media (prefers-reduced-motion: reduce) {
		.card[data-tier='prism'] .card-name {
			animation: none;
		}
	}
</style>
