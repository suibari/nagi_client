<script lang="ts">
	import type { WrappedView, WrappedWeekView } from '$lib/api/types';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { cloudOrder, weekRange } from '$lib/seasonal/cloud';
	import Icon from '../shell/Icon.svelte';
	import WrappedEmoji from './WrappedEmoji.svelte';

	/**
	 * ふりかえりの中身（SEASON-05）。週ごとの気分と時間帯は本人向けの応答にだけ入るので、
	 * 入っているときだけ「あなただけに表示」と添えて描く。回数も入っているときだけ出す。
	 */
	let { view }: { view: WrappedView } = $props();

	const weeks = $derived(view.weeks ?? []);
	const hours = $derived(view.hours ?? []);
	const peakHour = $derived(hours.length ? hours.indexOf(Math.max(...hours)) : undefined);
	const maxHour = $derived(Math.max(1, ...hours));
	const words = $derived(cloudOrder(view.words ?? []));
	const emojis = $derived(cloudOrder(view.emojis ?? []));
	const paragraphs = $derived(
		(view.review ?? '')
			.split(/\n\s*\n/)
			.map((p) => p.trim())
			.filter(Boolean),
	);

	// 感情グラフ。幅 W・高さ H の座標で描き、-5〜+5 を上下に写す。
	const W = 640;
	const H = 220;
	const PAD = 12;
	const x = (i: number) => (weeks.length <= 1 ? W / 2 : (i / (weeks.length - 1)) * W);
	const y = (v: number) => H / 2 - (v / 5) * (H / 2 - PAD);

	type Point = { index: number; week: Required<WrappedWeekView> };
	const segments = $derived.by(() => {
		const out: Point[][] = [];
		let run: Point[] = [];
		weeks.forEach((week, index) => {
			if (week.median === undefined) {
				if (run.length) out.push(run);
				run = [];
			} else run.push({ index, week: week as Required<WrappedWeekView> });
		});
		if (run.length) out.push(run);
		return out;
	});
	const line = (run: Point[]) => {
		// 中点を通る2次ベジェで角を丸める。
		const pts = run.map((p) => [x(p.index), y(p.week.median)]);
		if (pts.length === 1) return '';
		let d = `M${pts[0][0]},${pts[0][1]}`;
		for (let i = 1; i < pts.length; i++) {
			const [px, py] = pts[i - 1];
			const [cx, cy] = pts[i];
			d += ` Q${px},${py} ${(px + cx) / 2},${(py + cy) / 2}`;
		}
		const [lx, ly] = pts[pts.length - 1];
		return `${d} T${lx},${ly}`;
	};
	const band = (run: Point[]) =>
		run.length < 2
			? ''
			: `M${run.map((p) => `${x(p.index)},${y(p.week.q3)}`).join(' L')} L${[...run]
					.reverse()
					.map((p) => `${x(p.index)},${y(p.week.q1)}`)
					.join(' L')} Z`;
	const months = $derived(
		weeks.flatMap((week, index) => {
			const month = Number(week.start.slice(5, 7));
			const prev = index ? Number(weeks[index - 1].start.slice(5, 7)) : 0;
			return month !== prev ? [{ index, month }] : [];
		}),
	);
	const monthLabel = (month: number) =>
		i18n.locale === 'ja'
			? `${month}月`
			: new Date(Date.UTC(2026, month - 1, 1)).toLocaleDateString('en-US', {
					month: 'short',
					timeZone: 'UTC',
				});

	let activeWeek = $state<number>();
	let activeHour = $state<number>();
	const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);

	// 大きさの段階（1〜5）。
	const wordSize = [0, 0.875, 1.0625, 1.375, 1.75, 2.375];
	const emojiSize = [0, 1.5, 1.875, 2.25, 2.75, 3.25];
</script>

<div class="report">
	{#if weeks.length}
		<section class="block">
			<header class="block-head">
				<h3>{m.wrappedMoodTitle()}</h3>
				<span class="private"><Icon name="lock" size={14} />{m.wrappedOnlyYou()}</span>
			</header>
			<div class="mood">
				<div class="mood-scale" aria-hidden="true">
					<span>{m.wrappedMoodUp()}</span>
					<span>{m.wrappedMoodDown()}</span>
				</div>
				<div class="mood-plot">
					<svg
						viewBox="0 0 {W} {H}"
						preserveAspectRatio="none"
						role="img"
						aria-label={m.wrappedMoodAria()}
					>
						<line class="grid" x1="0" x2={W} y1={y(0)} y2={y(0)} />
						{#each months as tick (tick.index)}
							<line class="grid month" x1={x(tick.index)} x2={x(tick.index)} y1="0" y2={H} />
						{/each}
						{#each segments as run, i (i)}
							{#if run.length > 1}<path class="band" d={band(run)} />{/if}
							{#if run.length > 1}<path class="line" d={line(run)} />{/if}
						{/each}
						{#if activeWeek !== undefined && weeks[activeWeek]?.median !== undefined}
							<line class="cursor" x1={x(activeWeek)} x2={x(activeWeek)} y1="0" y2={H} />
						{/if}
					</svg>
					{#each segments as run, i (i)}
						{#each run as point (point.index)}
							{#if run.length === 1 || activeWeek === point.index}
								<span
									class="dot"
									class:active={activeWeek === point.index}
									style:left="{(x(point.index) / W) * 100}%"
									style:top="{(y(point.week.median) / H) * 100}%"
								></span>
							{/if}
						{/each}
					{/each}
					<div class="hit">
						{#each weeks as week, i (week.start)}
							<button
								type="button"
								class="hit-col"
								disabled={week.median === undefined}
								aria-label={week.median === undefined
									? weekRange(week.start, i18n.locale)
									: m.wrappedMoodTip({
											range: weekRange(week.start, i18n.locale),
											median: fmt(week.median),
											low: fmt(week.q1 ?? week.median),
											high: fmt(week.q3 ?? week.median),
										})}
								onpointerenter={() => (activeWeek = i)}
								onpointerleave={() => (activeWeek = undefined)}
								onfocus={() => (activeWeek = i)}
								onblur={() => (activeWeek = undefined)}
								onclick={() => (activeWeek = activeWeek === i ? undefined : i)}
							></button>
						{/each}
					</div>
					{#if activeWeek !== undefined && weeks[activeWeek]?.median !== undefined}
						{@const week = weeks[activeWeek]}
						<div
							class="tip"
							class:flip={x(activeWeek) > W * 0.7}
							style:left="{(x(activeWeek) / W) * 100}%"
							role="status"
						>
							<span class="tip-range">{weekRange(week.start, i18n.locale)}</span>
							<span class="tip-value">{fmt(week.median!)}</span>
							<span class="tip-sub"
								>{fmt(week.q1 ?? week.median!)} 〜 {fmt(week.q3 ?? week.median!)}</span
							>
						</div>
					{/if}
				</div>
				<div class="months" aria-hidden="true">
					{#each months as tick (tick.index)}
						<span style:left="{(x(tick.index) / W) * 100}%">{monthLabel(tick.month)}</span>
					{/each}
				</div>
			</div>
			<p class="note">{m.wrappedMoodNote()}</p>
		</section>
	{/if}

	{#if hours.length}
		<section class="block">
			<header class="block-head">
				<h3>{m.wrappedHoursTitle()}</h3>
				<span class="private"><Icon name="lock" size={14} />{m.wrappedOnlyYou()}</span>
			</header>
			<div class="hours">
				{#each hours as count, hour (hour)}
					<button
						type="button"
						class="bar-col"
						aria-label={m.wrappedHourTip({ hour, count })}
						onpointerenter={() => (activeHour = hour)}
						onpointerleave={() => (activeHour = undefined)}
						onfocus={() => (activeHour = hour)}
						onblur={() => (activeHour = undefined)}
						onclick={() => (activeHour = activeHour === hour ? undefined : hour)}
					>
						<span
							class="bar"
							class:peak={hour === peakHour}
							class:active={hour === activeHour}
							style:height="{Math.max((count / maxHour) * 100, 2)}%"
						></span>
						{#if activeHour === hour}
							<span class="tip small" class:flip={hour > 16} role="status"
								>{m.wrappedHourTip({ hour, count })}</span
							>
						{/if}
					</button>
				{/each}
			</div>
			<div class="hour-ticks" aria-hidden="true">
				<span>0</span><span>6</span><span>12</span><span>18</span><span>24</span>
			</div>
			{#if peakHour !== undefined}<p class="note">{m.wrappedHoursPeak({ hour: peakHour })}</p>{/if}
		</section>
	{/if}

	<section class="block">
		<header class="block-head"><h3>{m.wrappedWordsTitle()}</h3></header>
		<ul class="cloud words">
			{#each words as word (word.term)}
				<li class="w{word.weight}" style:font-size="{wordSize[word.weight] ?? 1}rem">
					{#if word.count !== undefined}
						<!-- 回数は本人だけ。ホバー・タップ（フォーカス）で出す。 -->
						<button
							type="button"
							class="tip-target"
							data-tip={m.wrappedCount({ count: word.count })}
							aria-label={`${word.term} ${m.wrappedCount({ count: word.count })}`}
							>{word.term}</button
						>
					{:else}
						{word.term}
					{/if}
				</li>
			{/each}
		</ul>
	</section>

	<section class="block">
		<header class="block-head"><h3>{m.wrappedEmojisTitle()}</h3></header>
		<ul class="cloud emojis">
			{#each emojis as item (item.emojiUri ?? item.emoji)}
				<li style:--size="{emojiSize[item.weight] ?? 2}rem">
					{#if item.count !== undefined}
						<button
							type="button"
							class="tip-target"
							data-tip={m.wrappedCount({ count: item.count })}
							aria-label={`${item.emoji} ${m.wrappedCount({ count: item.count })}`}
							><WrappedEmoji {item} /></button
						>
					{:else}
						<WrappedEmoji {item} />
					{/if}
				</li>
			{/each}
		</ul>
		<p class="note">{m.wrappedEmojisNote()}</p>
	</section>

	<section class="block review">
		<header class="block-head"><h3>{m.wrappedReviewTitle()}</h3></header>
		{#if paragraphs.length}
			{#each paragraphs as paragraph, i (i)}<p>{paragraph}</p>{/each}
		{:else}
			<p class="note">{m.wrappedReviewMissing()}</p>
		{/if}
	</section>
</div>

<style>
	.report {
		display: grid;
		gap: 16px;
	}
	.block {
		padding: 20px 24px 24px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--surface-1);
	}
	.block-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 16px;
	}
	h3 {
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
		color: var(--text-strong);
	}
	.private {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 0.75rem;
		color: var(--text-faint);
	}
	.note {
		margin: 12px 0 0;
		font-size: 0.8125rem;
		color: var(--text-faint);
	}

	/* 週ごとの気分 */
	.mood {
		display: grid;
		grid-template-columns: auto 1fr;
		grid-template-rows: auto auto;
		column-gap: 12px;
		row-gap: 8px;
	}
	.mood-scale {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		font-size: 0.75rem;
		color: var(--text-faint);
	}
	.mood-plot {
		position: relative;
		height: 220px;
	}
	.mood-plot svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.grid {
		stroke: var(--line);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	.grid.month {
		stroke-dasharray: 2 4;
	}
	.band {
		fill: var(--accent-soft);
		opacity: 0.7;
	}
	.line {
		fill: none;
		stroke: var(--accent-strong);
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-linejoin: round;
		vector-effect: non-scaling-stroke;
	}
	.cursor {
		stroke: var(--text-faint);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	.dot {
		position: absolute;
		width: 8px;
		height: 8px;
		margin: -4px 0 0 -4px;
		border-radius: 50%;
		background: var(--accent-strong);
		pointer-events: none;
	}
	.dot.active {
		width: 12px;
		height: 12px;
		margin: -6px 0 0 -6px;
		border: 2px solid var(--surface-1);
	}
	.hit {
		position: absolute;
		inset: 0;
		display: flex;
	}
	.hit-col {
		flex: 1;
		padding: 0;
		border: 0;
		background: none;
		cursor: crosshair;
	}
	.hit-col:disabled {
		cursor: default;
	}
	.hit-col:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
	}
	.months {
		grid-column: 2;
		position: relative;
		height: 16px;
		font-size: 0.75rem;
		color: var(--text-faint);
	}
	.months span {
		position: absolute;
		white-space: nowrap;
	}

	/* ホバーの数値 */
	.tip {
		position: absolute;
		top: 0;
		z-index: 2;
		display: grid;
		gap: 2px;
		min-width: 96px;
		padding: 8px 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface-1);
		box-shadow: 0 4px 12px rgba(20, 30, 40, 0.08);
		transform: translateX(8px);
		pointer-events: none;
	}
	.tip.flip {
		transform: translateX(calc(-100% - 8px));
	}
	.tip-range {
		font-size: 0.75rem;
		color: var(--text-faint);
	}
	.tip-value {
		font-size: 1.25rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--text-strong);
	}
	.tip-sub {
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
	}
	.tip.small {
		top: auto;
		bottom: calc(100% + 4px);
		left: 50%;
		min-width: 0;
		white-space: nowrap;
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
		color: var(--text-strong);
		transform: translateX(-50%);
	}
	.tip.small.flip {
		transform: translateX(-85%);
	}

	/* 時間帯 */
	.hours {
		display: flex;
		align-items: flex-end;
		gap: 4px;
		height: 96px;
	}
	.bar-col {
		position: relative;
		display: flex;
		align-items: flex-end;
		flex: 1;
		height: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: default;
	}
	.bar-col:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.bar {
		width: 100%;
		border-radius: 4px 4px 0 0;
		background: var(--surface-3);
		transition: background-color 120ms ease;
	}
	.bar.peak {
		background: var(--accent-strong);
	}
	.bar.active:not(.peak) {
		background: var(--accent-border);
	}
	.hour-ticks {
		display: flex;
		justify-content: space-between;
		margin-top: 4px;
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--text-faint);
	}

	/* ワードクラウド */
	.cloud {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: center;
		gap: 4px 16px;
		margin: 0;
		padding: 8px 0;
		list-style: none;
	}
	.cloud li {
		position: relative;
		line-height: 1.3;
		outline: none;
	}
	.words li {
		color: var(--text-muted);
	}
	.words .w3 {
		color: var(--text);
	}
	.words .w4 {
		color: var(--text-strong);
		font-weight: 600;
	}
	.words .w5 {
		color: var(--accent-strong);
		font-weight: 600;
	}
	.emojis {
		align-items: center;
		gap: 12px 16px;
	}
	.emojis li {
		display: grid;
		place-items: center;
		font-size: var(--size);
		--wrapped-emoji-size: var(--size);
	}
	.tip-target {
		position: relative;
		display: inline-grid;
		place-items: center;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		cursor: default;
	}
	.tip-target:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
		border-radius: 4px;
	}
	.tip-target:hover::after,
	.tip-target:focus::after {
		content: attr(data-tip);
		position: absolute;
		bottom: calc(100% + 4px);
		left: 50%;
		z-index: 2;
		padding: 4px 8px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--surface-1);
		color: var(--text-strong);
		font-size: 0.8125rem;
		font-weight: 400;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		transform: translateX(-50%);
		box-shadow: 0 4px 12px rgba(20, 30, 40, 0.08);
	}

	/* 総評 */
	.review p {
		margin: 0 0 12px;
		line-height: 1.9;
		color: var(--text);
		white-space: pre-line;
	}
	.review p:last-child {
		margin-bottom: 0;
	}

	@media (max-width: 520px) {
		.block {
			padding: 16px 16px 20px;
		}
		.mood-plot {
			height: 180px;
		}
	}
</style>
