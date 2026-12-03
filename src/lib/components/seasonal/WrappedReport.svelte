<script lang="ts">
	import type { WrappedView, WrappedWeekView } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import WrappedEmoji from './WrappedEmoji.svelte';

	/**
	 * ふりかえりの中身（SEASON-05）。回数は応答に入っているときだけ（本人のとき）出す。
	 * 気分の目盛りと時間帯の件数は、本人にも出さない。
	 */
	let { view }: { view: WrappedView } = $props();

	const weeks = $derived(view.weeks ?? []);
	const hours = $derived(view.hours ?? []);
	const peakHour = $derived(hours.length ? hours.indexOf(Math.max(...hours)) : undefined);
	const paragraphs = $derived(
		(view.review ?? '')
			.split(/\n\s*\n/)
			.map((p) => p.trim())
			.filter(Boolean),
	);

	// 感情グラフ。1週 = 幅 STEP、気分 -5〜+5 を高さ 8〜92 に写す。
	const STEP = 10;
	const HEIGHT = 100;
	const y = (value: number) => 50 - value * 8.4;
	const x = (index: number) => index * STEP + STEP / 2;
	const width = $derived(Math.max(weeks.length * STEP, STEP));

	/** 気分の読めない週で線と帯を切る（DIARY-02 と同じ読み方）。 */
	function runs(list: WrappedWeekView[]) {
		const out: { index: number; week: Required<WrappedWeekView> }[][] = [];
		let current: { index: number; week: Required<WrappedWeekView> }[] = [];
		list.forEach((week, index) => {
			if (week.median === undefined) {
				if (current.length) out.push(current);
				current = [];
				return;
			}
			current.push({ index, week: week as Required<WrappedWeekView> });
		});
		if (current.length) out.push(current);
		return out;
	}
	const segments = $derived(runs(weeks));
	const bandPath = (run: ReturnType<typeof runs>[number]) =>
		run.length === 1
			? ''
			: `M${run.map((p) => `${x(p.index)},${y(p.week.q3)}`).join(' L')} L${[...run]
					.reverse()
					.map((p) => `${x(p.index)},${y(p.week.q1)}`)
					.join(' L')} Z`;
	const linePath = (run: ReturnType<typeof runs>[number]) =>
		`M${run.map((p) => `${x(p.index)},${y(p.week.median)}`).join(' L')}`;

	/** 横軸の月の切れ目（数値ではなく暦の目印）。 */
	const monthTicks = $derived(
		weeks.flatMap((week, index) => {
			const month = Number(week.start.slice(5, 7));
			const previous = index ? Number(weeks[index - 1].start.slice(5, 7)) : 0;
			return month !== previous ? [{ index, month }] : [];
		}),
	);
</script>

<div class="report">
	<section class="block">
		<h3>{m.wrappedMoodTitle()}</h3>
		<div class="mood-chart">
			<span class="mood-label up">{m.wrappedMoodUp()}</span>
			<span class="mood-label down">{m.wrappedMoodDown()}</span>
			<svg
				viewBox="0 0 {width} {HEIGHT}"
				preserveAspectRatio="none"
				role="img"
				aria-label={m.wrappedMoodAria()}
			>
				<line class="zero" x1="0" x2={width} y1={y(0)} y2={y(0)} />
				{#each segments as run, i (i)}
					{#if run.length > 1}<path class="band" d={bandPath(run)} />{/if}
					{#if run.length > 1}
						<path class="line" d={linePath(run)} />
					{:else}
						<circle class="dot" cx={x(run[0].index)} cy={y(run[0].week.median)} r="2.2" />
					{/if}
				{/each}
			</svg>
			<div class="months" aria-hidden="true">
				{#each monthTicks as tick (tick.index)}
					<span style:left="{(x(tick.index) / width) * 100}%">{tick.month}</span>
				{/each}
			</div>
		</div>
		<p class="note">{m.wrappedMoodNote()}</p>
	</section>

	<section class="block">
		<h3>{m.wrappedHoursTitle()}</h3>
		<div class="hours" aria-hidden="true">
			{#each hours as value, hour (hour)}
				<span class="bar" class:peak={hour === peakHour} style:height="{Math.max(value * 100, 3)}%"
				></span>
			{/each}
		</div>
		<div class="hour-ticks" aria-hidden="true">
			<span>0</span><span>6</span><span>12</span><span>18</span><span>24</span>
		</div>
		{#if peakHour !== undefined}<p class="peak-text">
				{m.wrappedHoursPeak({ hour: peakHour })}
			</p>{/if}
	</section>

	<section class="block">
		<h3>{m.wrappedWordsTitle()}</h3>
		<ol class="ranking">
			{#each view.words ?? [] as word, i (word.term)}
				<li class:first={i === 0}>
					<span class="term">{word.term}</span>
					{#if word.count !== undefined}<span class="count"
							>{m.wrappedCount({ count: word.count })}</span
						>{/if}
				</li>
			{/each}
		</ol>
	</section>

	<section class="block">
		<h3>{m.wrappedEmojisTitle()}</h3>
		<ol class="emojis">
			{#each view.emojis ?? [] as item (item.emojiUri ?? item.emoji)}
				<li>
					<WrappedEmoji {item} />
					{#if item.count !== undefined}<span class="count"
							>{m.wrappedCount({ count: item.count })}</span
						>{/if}
				</li>
			{/each}
		</ol>
		<p class="note">{m.wrappedEmojisNote()}</p>
	</section>

	<section class="block review">
		<h3>{m.wrappedReviewTitle()}</h3>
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
		gap: 1rem;
	}
	.block {
		padding: 1rem 1.1rem 1.1rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-m, 12px);
		background: var(--surface-1);
	}
	h3 {
		margin: 0 0 0.75rem;
		font-size: 0.95rem;
		color: var(--text-strong);
	}
	.note {
		margin: 0.6rem 0 0;
		font-size: 0.8rem;
		color: var(--text-faint);
	}
	.mood-chart {
		position: relative;
		padding: 1.2rem 0 1.4rem;
	}
	.mood-chart svg {
		display: block;
		width: 100%;
		height: 9rem;
		overflow: visible;
	}
	.mood-label {
		position: absolute;
		left: 0;
		font-size: 0.7rem;
		color: var(--text-faint);
	}
	.mood-label.up {
		top: 0;
	}
	.mood-label.down {
		bottom: 1.4rem;
		transform: translateY(100%);
	}
	.zero {
		stroke: var(--line-strong);
		stroke-width: 0.6;
		stroke-dasharray: 2 2;
		vector-effect: non-scaling-stroke;
	}
	.band {
		fill: var(--accent-soft);
		opacity: 0.8;
	}
	.line {
		fill: none;
		stroke: var(--accent-strong);
		stroke-width: 2;
		stroke-linejoin: round;
		vector-effect: non-scaling-stroke;
	}
	.dot {
		fill: var(--accent-strong);
	}
	.months {
		position: absolute;
		inset-inline: 0;
		bottom: 0;
		height: 1rem;
		font-size: 0.7rem;
		color: var(--text-faint);
	}
	.months span {
		position: absolute;
		transform: translateX(-50%);
	}
	.hours {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		height: 6rem;
	}
	.bar {
		flex: 1;
		border-radius: 3px 3px 0 0;
		background: var(--accent-border);
	}
	.bar.peak {
		background: var(--accent-strong);
	}
	.hour-ticks {
		display: flex;
		justify-content: space-between;
		margin-top: 0.25rem;
		font-size: 0.7rem;
		color: var(--text-faint);
	}
	.peak-text {
		margin: 0.5rem 0 0;
		font-size: 0.85rem;
		color: var(--text);
	}
	.ranking {
		display: grid;
		gap: 0.35rem;
		margin: 0;
		padding-inline-start: 1.6rem;
	}
	.ranking li {
		font-size: 1rem;
		color: var(--text);
	}
	.ranking li.first .term {
		font-size: 1.3rem;
		font-weight: 700;
		color: var(--text-strong);
	}
	.count {
		margin-inline-start: 0.5rem;
		font-size: 0.8rem;
		color: var(--text-faint);
	}
	.emojis {
		display: flex;
		flex-wrap: wrap;
		gap: 0.9rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.emojis li {
		display: grid;
		justify-items: center;
		gap: 0.2rem;
		min-width: 3rem;
	}
	.emojis .count {
		margin: 0;
	}
	.review p {
		margin: 0 0 0.8rem;
		line-height: 1.85;
		color: var(--text);
		white-space: pre-line;
	}
	.review p:last-child {
		margin-bottom: 0;
	}
</style>
