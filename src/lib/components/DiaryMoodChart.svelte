<script lang="ts">
	import Spinner from '$lib/components/Spinner.svelte';
	import { getDiaries } from '$lib/api/appview';
	import type { DiaryMoodView, DiaryView } from '$lib/api/types';
	import { buildDiaryGraphForDate } from '$lib/diary/calendar';
	import {
		blueskyMoodRange,
		clampMoodZoom,
		formatValence,
		MOOD_DEFAULT_ZOOM,
		MOOD_ZOOM_LEVELS,
		moodClockFromPage,
		moodsFromPage,
		moodPostAnchorId,
		replaceMood,
		summarizeMoodDays,
		type MoodClock,
	} from '$lib/diary/mood';
	import { m, dateLocale } from '$lib/i18n/i18n.svelte';
	import { tick, untrack } from 'svelte';
	import MoodDayBar from './MoodDayBar.svelte';
	import MoodDayPosts from './MoodDayPosts.svelte';

	/**
	 * 日記ページの「感情グラフ」タブ。投稿ごとの気分（-5〜+5）を、日ごとの中央50%の帯と
	 * 中央値の線で見せる。日付を押すと、その日の点（投稿）と日記へのリンクを表示する。
	 * selected と anchorDate の役割は DiaryCalendar と同じ（選択はタブ間で共有する）。
	 *
	 * 月間アクティビティに埋め込むときは、取得済みの data と表示する日 days を親から受け取る。
	 * そのときは横幅いっぱいに収めて（ズームなし）、日ごとの投稿一覧は親の詳細欄に任せる。
	 * 埋め込みでは、ステータス行がその日の見出しを兼ね、直下に1日の気分の横バーを出す。
	 * 何も選んでいないときは fallbackDate（親が詳細欄に出している日）を見出しにする。
	 *
	 * 単独表示（/about・ランディングのサンプル）でも、ステータス行の下に同じ横バーを出し、
	 * その下にその日の投稿の縦タイムラインを置く（実際の画面と同じ並び）。
	 * 横バーの点を押すと、縦タイムラインの該当の行へ移る。
	 */
	let {
		did,
		anchorDate,
		selected = $bindable(),
		preview,
		data,
		days: daysOverride,
		fallbackDate,
		onjump,
	}: {
		did: string;
		anchorDate?: string;
		selected?: string;
		/**
		 * サインイン前の /about で見せるサンプル。渡されたらAPIを叩かず、これをグラフにする。
		 * 投稿の行はリンクにせず、日記への導線も出さない（どちらも実在しない）。
		 */
		preview?: { moods: DiaryMoodView[]; entries?: DiaryView[] };
		data?: {
			moods: DiaryMoodView[];
			entries: DiaryView[];
			pending: number;
			clock?: MoodClock;
			loading: boolean;
			error: string;
		};
		days?: string[];
		fallbackDate?: string;
		/** 横バーの点を押したとき。親が該当の投稿の行へ移る。 */
		onjump?: (point: DiaryMoodView) => void;
	} = $props();

	const embedded = $derived(data !== undefined);

	const uid = $props.id();
	const gradientId = `mood-scale-${uid}`;
	const legendId = `mood-legend-${uid}`;
	const HEIGHT = 200;
	const PAD_TOP = 10;
	const PAD_BOTTOM = 22;
	const PAD_END = 8;

	const graph = $derived(buildDiaryGraphForDate(anchorDate));
	const days = $derived(
		daysOverride ??
			graph.weeks
				.flat()
				.filter((day) => !day.future)
				.map((day) => day.date),
	);
	let moods = $state<DiaryMoodView[]>([]);
	let entries = $state<DiaryView[]>([]);
	let pending = $state(0);
	let clock = $state<MoodClock>();
	let loading = $state(true);
	let error = $state('');
	let hovered = $state<string | undefined>();
	let zoom = $state(MOOD_DEFAULT_ZOOM);
	let scroller = $state<HTMLDivElement>();
	let scrollerWidth = $state(0);
	let loadVersion = 0;
	let scrolledKey = '';
	type Loaded = {
		moods: DiaryMoodView[];
		entries: DiaryView[];
		pending: number;
		clock?: MoodClock;
	};
	const cache = new Map<string, Loaded>();

	// 埋め込み（1か月）は横幅いっぱいに割り付ける。測れるまでは既定の段で描く。
	const px = $derived(
		embedded && scrollerWidth > 0 && days.length
			? Math.max(MOOD_ZOOM_LEVELS[0], (scrollerWidth - PAD_END) / days.length)
			: MOOD_ZOOM_LEVELS[zoom],
	);
	const width = $derived(days.length * px + PAD_END);
	const y = (value: number) => PAD_TOP + ((5 - value) / 10) * (HEIGHT - PAD_TOP - PAD_BOTTOM);
	/**
	 * 1日の帯。中央50%（第1〜第3四分位）を、両端の丸いバーで描く。
	 * 値が1つしかない日（-3 だけの日など）は高さが0になるので、バーの幅ぶんの丸として出す。
	 * 拡大してもバーは太くしすぎない（8px まで）。細いほうが日ごとの並びが読みやすい。
	 */
	const bar = (index: number, q1: number, q3: number) => {
		const barWidth = Math.max(2, Math.min(px * 0.6, 8));
		const top = y(q3);
		const height = Math.max(y(q1) - top, barWidth);
		const middle = (y(q1) + top) / 2;
		return {
			x: index * px + (px - barWidth) / 2,
			y: middle - height / 2,
			width: barWidth,
			height,
			radius: barWidth / 2,
		};
	};
	const summary = $derived(summarizeMoodDays(moods));
	const diaryByDate = $derived(new Map(entries.map((entry) => [entry.date, entry])));
	const selectedDay = $derived(selected ? summary.get(selected) : undefined);
	const selectedDiary = $derived(selected ? diaryByDate.get(selected) : undefined);
	const focusDay = $derived(hovered ?? selected ?? (embedded ? fallbackDate : undefined));
	const focusSummary = $derived(focusDay ? summary.get(focusDay) : undefined);

	/**
	 * 投稿のない日で線を切る。帯と同じく、その日の中央値だけを結ぶ。
	 * Bluesky 由来だけの日どうしをつなぐ区間は破線の側へ描き分ける（DIARY-10）。
	 */
	const medianPaths = $derived.by(() => {
		let solid = '';
		let dashed = '';
		let previous: { x: number; y: number; bluesky: boolean } | undefined;
		days.forEach((date, index) => {
			const day = summary.get(date);
			if (!day) {
				previous = undefined;
				return;
			}
			const point = { x: index * px + px / 2, y: y(day.median), bluesky: day.bluesky };
			if (previous) {
				const segment = `M${previous.x},${previous.y}L${point.x},${point.y}`;
				if (previous.bluesky && point.bluesky) dashed += segment;
				else solid += segment;
			}
			previous = point;
		});
		return { solid, dashed };
	});
	const seedRange = $derived(blueskyMoodRange(moods, days));
	const seedBox = $derived.by(() => {
		if (!seedRange) return undefined;
		const start = days.indexOf(seedRange.from);
		const end = days.indexOf(seedRange.to);
		return start < 0 || end < 0 ? undefined : { x: start * px, width: (end - start + 1) * px };
	});
	const monthTicks = $derived(
		days.flatMap((date, index) =>
			index === 0 || date.endsWith('-01') ? [{ date, x: index * px }] : [],
		),
	);

	$effect(() => {
		if (!data) return;
		moods = data.moods;
		entries = data.entries;
		pending = data.pending;
		clock = data.clock;
		loading = data.loading;
		error = data.error;
	});

	$effect(() => {
		const actor = did;
		const { from, to } = graph;
		if (!actor || data) return;
		const key = `${actor}:${from}:${to}`;
		const version = ++loadVersion;
		const apply = (value: Loaded) => {
			moods = value.moods;
			entries = value.entries;
			pending = value.pending;
			clock = value.clock;
		};
		if (preview) {
			apply({ moods: preview.moods, entries: preview.entries ?? [], pending: 0 });
			loading = false;
			error = '';
			void scrollToInitial(key);
			return;
		}
		const cached = cache.get(key);
		if (cached) {
			apply(cached);
			loading = false;
			error = '';
			void scrollToInitial(key);
			return;
		}
		loading = true;
		error = '';
		getDiaries(actor, { from, to, moods: true, blueskyMoods: true })
			.then((page) => {
				if (version !== loadVersion) return;
				const value = {
					moods: moodsFromPage(page),
					entries: page.items,
					pending: page.moodPending ?? 0,
					clock: moodClockFromPage(page),
				};
				cache.set(key, value);
				apply(value);
			})
			.catch((cause) => {
				if (version === loadVersion)
					error = cause instanceof Error ? cause.message : m.diaryFetchFailed();
			})
			.finally(() => {
				if (version !== loadVersion) return;
				loading = false;
				void scrollToInitial(key);
			});
	});

	/** 本人が点を直したら、表示中の点とキャッシュの両方を差し替える。 */
	function changeMood(uri: string, next: DiaryMoodView | undefined) {
		moods = replaceMood(moods, uri, next);
		for (const value of cache.values()) value.moods = replaceMood(value.moods, uri, next);
	}

	/** 開いたときは選択中の日を中央に、無ければ今日（右端）を見せる。 */
	async function scrollToInitial(key: string) {
		await tick();
		if (!scroller || scrolledKey === key) return;
		scrolledKey = key;
		const target = untrack(() => selected);
		const index = target ? days.indexOf(target) : -1;
		scroller.scrollLeft =
			index >= 0 ? index * px + px / 2 - scroller.clientWidth / 2 : scroller.scrollWidth;
	}

	/** anchorX（スクロール領域内の横位置）にある日を動かさずに段を変える。 */
	async function setZoom(next: number, anchorX?: number) {
		const level = clampMoodZoom(next);
		if (level === zoom || !scroller) return;
		const offset = anchorX ?? scroller.clientWidth / 2;
		const dayAt = (scroller.scrollLeft + offset) / px;
		zoom = level;
		await tick();
		scroller.scrollLeft = dayAt * MOOD_ZOOM_LEVELS[level] - offset;
	}

	// Ctrl/⌘ + ホイール（トラックパッドのピンチも同じイベントで来る）で拡大・縮小。
	// ページのズームを止めるには passive: false で preventDefault する必要がある。
	$effect(() => {
		const element = scroller;
		if (!element || embedded) return;
		let accumulated = 0;
		const onWheel = (event: WheelEvent) => {
			if (!event.ctrlKey && !event.metaKey) return;
			event.preventDefault();
			accumulated += event.deltaY;
			if (Math.abs(accumulated) < 40) return;
			const step = accumulated < 0 ? 1 : -1;
			accumulated = 0;
			void setZoom(zoom + step, event.clientX - element.getBoundingClientRect().left);
		};
		element.addEventListener('wheel', onWheel, { passive: false });
		return () => element.removeEventListener('wheel', onWheel);
	});

	/**
	 * グラフの外を押したら選択を外す。開いている投稿一覧と日記リンクの中（本文を選んだり
	 * リンクを押したりする場所）、ズーム、タブは除く。タブを除かないと、日記タブへ
	 * 切り替えた瞬間に選択が消えて日付を引き継げない。Esc でも外せる。
	 * 埋め込みのときは親（月間アクティビティ）が同じことをする。
	 */
	$effect(() => {
		if (!selected || embedded) return;
		const onClick = (event: MouseEvent) => {
			const target = event.target;
			if (!(target instanceof Element) || !target.isConnected) return;
			if (target.closest('[data-mood-keep], [role="tab"]')) return;
			selected = undefined;
		};
		const onKeydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') selected = undefined;
		};
		document.addEventListener('click', onClick);
		document.addEventListener('keydown', onKeydown);
		return () => {
			document.removeEventListener('click', onClick);
			document.removeEventListener('keydown', onKeydown);
		};
	});

	function select(date: string) {
		selected = selected === date ? undefined : date;
	}

	/** 単独表示で横バーの点を押したとき。その日を選び、縦タイムラインの行へ移って光らせる。 */
	async function jumpToRow(point: DiaryMoodView) {
		selected = point.date;
		hovered = undefined;
		await tick();
		const row = document.getElementById(moodPostAnchorId(point.uri));
		if (!row) return;
		const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
		row.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
		row.focus({ preventScroll: true });
		row.removeAttribute('data-flash');
		void row.offsetWidth;
		row.setAttribute('data-flash', '');
		row.addEventListener('animationend', () => row.removeAttribute('data-flash'), { once: true });
	}

	const longDate = (date: string) =>
		new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), {
			year: 'numeric',
			month: 'long',
			day: 'numeric',
		});
	const monthLabel = (date: string) =>
		new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), { month: 'short' });
	const shortDate = (date: string) =>
		new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), { day: 'numeric' });
	const medianLabel = (value: number) => formatValence(Math.round(value * 10) / 10);
</script>

<section class="mood card" class:mood--embedded={embedded}>
	<header class="mood-head">
		<div>
			<h2>{m.moodTitle()}</h2>
			{#if !embedded}
				<p>{longDate(graph.from)} – {longDate(graph.to)}</p>
			{/if}
		</div>
		{#if !embedded}<div
				class="mood-zoom"
				data-mood-keep
				role="group"
				aria-label={m.moodZoomHint()}
				title={m.moodZoomHint()}
			>
				<button
					type="button"
					aria-label={m.moodZoomOut()}
					disabled={zoom === 0}
					onclick={() => setZoom(zoom - 1)}>−</button
				>
				<button
					type="button"
					aria-label={m.moodZoomIn()}
					disabled={zoom === MOOD_ZOOM_LEVELS.length - 1}
					onclick={() => setZoom(zoom + 1)}>+</button
				>
			</div>{/if}
	</header>

	{#if error}
		<div class="state error">{error}</div>
	{:else}
		<div class="mood-chart">
			<svg class="mood-axis" width="26" height={HEIGHT} aria-hidden="true">
				{#each [5, 0, -5] as value (value)}
					<text x="22" y={y(value) + 3} text-anchor="end">{formatValence(value)}</text>
				{/each}
			</svg>
			<div
				class="mood-scroll"
				data-mood-keep
				bind:this={scroller}
				bind:clientWidth={scrollerWidth}
				aria-busy={loading}
			>
				<svg
					{width}
					height={HEIGHT}
					role="group"
					aria-label={m.moodGraphAria()}
					aria-describedby={legendId}
					onmouseleave={() => (hovered = undefined)}
				>
					<defs>
						<!-- 値の高さで色が決まるよう、グラフ全体の縦軸に1本だけ張る（userSpaceOnUse）。 -->
						<linearGradient
							id={gradientId}
							gradientUnits="userSpaceOnUse"
							x1="0"
							x2="0"
							y1={y(-5)}
							y2={y(5)}
						>
							<stop offset="0" style="stop-color: var(--mood-scale-1)" />
							<stop offset="0.25" style="stop-color: var(--mood-scale-2)" />
							<stop offset="0.5" style="stop-color: var(--mood-scale-3)" />
							<stop offset="0.75" style="stop-color: var(--mood-scale-4)" />
							<stop offset="1" style="stop-color: var(--mood-scale-5)" />
						</linearGradient>
					</defs>
					{#each [5, -5] as value (value)}
						<line class="mood-grid" x1="0" x2={width} y1={y(value)} y2={y(value)} />
					{/each}
					<line class="mood-zero" x1="0" x2={width} y1={y(0)} y2={y(0)} />
					{#if embedded}
						<!-- 1か月だけなので、月の目盛りの代わりに 1・8・15・22・29 日を置く。 -->
						{#each days as date, index (date)}
							{#if index % 7 === 0}
								<text class="mood-month" x={index * px + px / 2} y={HEIGHT - 6} text-anchor="middle"
									>{shortDate(date)}</text
								>
							{/if}
						{/each}
					{:else}
						{#each monthTicks as month (month.date)}
							<line
								class="mood-grid"
								x1={month.x}
								x2={month.x}
								y1={PAD_TOP}
								y2={HEIGHT - PAD_BOTTOM}
							/>
							<text class="mood-month" x={month.x + 2} y={HEIGHT - 6}>{monthLabel(month.date)}</text
							>
						{/each}
					{/if}

					{#if selected && days.includes(selected)}
						<rect
							class="mood-selected"
							x={days.indexOf(selected) * px}
							y={PAD_TOP - 4}
							width={px}
							height={HEIGHT - PAD_TOP - PAD_BOTTOM + 8}
							rx="2"
						/>
					{/if}

					{#if seedBox}
						<rect
							class="mood-seed-range"
							x={seedBox.x}
							y={PAD_TOP - 4}
							width={seedBox.width}
							height={HEIGHT - PAD_TOP - PAD_BOTTOM + 8}
						/>
					{/if}

					{#each days as date, index (date)}
						{@const day = summary.get(date)}
						{#if day}
							{@const shape = bar(index, day.q1, day.q3)}
							<rect
								class="mood-band"
								class:mood-band--bluesky={day.bluesky}
								fill={`url(#${gradientId})`}
								x={shape.x}
								y={shape.y}
								width={shape.width}
								height={shape.height}
								rx={shape.radius}
							/>
						{/if}
					{/each}
					<path class="mood-median" d={medianPaths.solid} />
					<path class="mood-median mood-median--bluesky" d={medianPaths.dashed} />

					{#each days as date, index (date)}
						{@const day = summary.get(date)}
						{@const hasDiary = diaryByDate.has(date)}
						<rect
							class="mood-hit"
							x={index * px}
							y="0"
							width={px}
							height={HEIGHT - PAD_BOTTOM}
							role="button"
							tabindex={day || hasDiary ? 0 : -1}
							data-date={date}
							aria-pressed={selected === date}
							aria-label={day
								? m.moodDayAria({
										date: longDate(date),
										count: day.points.length,
										median: medianLabel(day.median),
									})
								: longDate(date)}
							onmouseenter={() => (hovered = date)}
							onfocus={() => (hovered = date)}
							onblur={() => (hovered = undefined)}
							onclick={() => select(date)}
							onkeydown={(event) => {
								if (event.key !== 'Enter' && event.key !== ' ') return;
								event.preventDefault();
								select(date);
							}}
						/>
					{/each}
				</svg>
			</div>
		</div>

		<div class="mood-legend" id={legendId}>
			<span><i class="swatch swatch--band" aria-hidden="true"></i>{m.moodLegendBand()}</span>
			<span><i class="swatch swatch--median" aria-hidden="true"></i>{m.moodLegendMedian()}</span>
			{#if seedRange}
				<span
					><i class="swatch swatch--band swatch--bluesky" aria-hidden="true"
					></i>{m.moodLegendBluesky()}</span
				>
			{/if}
		</div>
		{#if seedRange}
			<p class="mood-seed-note">
				{m.moodSeedNote({ from: longDate(seedRange.from), to: longDate(seedRange.to) })}
			</p>
		{/if}

		<p class="mood-status" aria-live="polite">
			{#if loading}
				<Spinner inline size="sm" />
			{:else if focusDay}
				<strong>{longDate(focusDay)}</strong>
				{#if focusSummary}
					· {m.moodDayPosts({ count: focusSummary.points.length })} · {m.moodMedian({
						value: medianLabel(focusSummary.median),
					})}
				{/if}
			{:else if moods.length}
				{m.moodSelectHint()}
			{:else}
				{m.moodEmpty()}
			{/if}
		</p>
		{#if focusDay && !loading}
			<div data-mood-keep>
				<MoodDayBar
					date={focusDay}
					day={focusSummary}
					{clock}
					onjump={embedded ? onjump : jumpToRow}
				/>
			</div>
		{/if}
		{#if pending > 0}
			<p class="mood-pending">{m.moodPending({ count: pending })}</p>
		{/if}

		{#if selected && !loading && !embedded}
			<div class="mood-selection" data-mood-keep>
				<MoodDayPosts
					date={selected}
					day={selectedDay}
					preview={Boolean(preview)}
					{clock}
					onchange={preview ? undefined : changeMood}
				/>
				{#if selectedDiary && !preview}
					<a class="mood-diary-link" href={`/diary?date=${selectedDiary.date}`}>
						{m.chronicleOpenDiary()} →
					</a>
				{/if}
			</div>
		{/if}
		{#if !embedded}
			<p class="mood-about">{m.moodAbout()}</p>
		{/if}
	{/if}
</section>

<style>
	.mood-diary-link {
		justify-self: start;
		font-size: 12px;
		color: var(--accent-strong);
	}

	.mood--embedded .mood-scroll {
		overflow-x: hidden;
	}
	.mood {
		padding: 16px;
		display: grid;
		gap: 12px;
		min-inline-size: 0;
		max-inline-size: 100%;
	}
	.mood-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	.mood-head h2 {
		font-size: 15px;
		font-weight: 800;
		color: var(--text-strong);
	}
	.mood-head p {
		margin-top: 2px;
		font-size: 11px;
		color: var(--text-faint);
	}
	.mood-zoom {
		display: flex;
		gap: 4px;
	}
	.mood-zoom button {
		inline-size: 32px;
		block-size: 32px;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--bg-raised);
		color: var(--text);
		font-size: 16px;
		font-weight: 700;
		line-height: 1;
	}
	.mood-zoom button:disabled {
		color: var(--text-faint);
		opacity: 0.5;
	}
	.mood-chart {
		display: flex;
		min-inline-size: 0;
	}
	.mood-axis {
		flex: 0 0 auto;
	}
	.mood-axis text,
	.mood-month {
		fill: var(--text-faint);
		font-size: 10px;
	}
	.mood-scroll {
		flex: 1 1 auto;
		min-inline-size: 0;
		overflow-x: auto;
		overflow-y: hidden;
		overscroll-behavior-inline: contain;
		-webkit-overflow-scrolling: touch;
		scrollbar-width: thin;
		scrollbar-color: color-mix(in srgb, var(--text-faint), transparent 35%) transparent;
	}
	.mood-scroll svg {
		display: block;
	}
	.mood-grid {
		stroke: var(--line);
		stroke-dasharray: 2 3;
	}
	.mood-zero {
		stroke: var(--line-strong);
	}
	.mood-median {
		fill: none;
		stroke: var(--mood-median);
		stroke-width: 1.5;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	.mood-median--bluesky {
		stroke-dasharray: 4 3;
		opacity: 0.8;
	}
	.mood-band--bluesky {
		fill-opacity: 0.45;
		stroke: var(--text-faint);
		stroke-width: 1;
		stroke-dasharray: 2 2;
	}
	.mood-seed-range {
		fill: color-mix(in srgb, var(--text-faint) 7%, transparent);
	}
	.mood-selected {
		fill: var(--accent-weak);
		stroke: var(--focus-ring);
	}
	.mood-hit {
		fill: transparent;
		cursor: pointer;
		outline: none;
	}
	.mood-hit:hover,
	.mood-hit:focus-visible {
		fill: color-mix(in srgb, var(--text-faint) 12%, transparent);
	}
	.mood-legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		font-size: 11px;
		color: var(--text-muted);
	}
	.swatch {
		display: inline-block;
		margin-inline-end: 5px;
		vertical-align: middle;
	}
	.swatch--band {
		inline-size: 10px;
		block-size: 12px;
		border-radius: 2px;
		background: linear-gradient(
			to top,
			var(--mood-scale-1),
			var(--mood-scale-2),
			var(--mood-scale-3),
			var(--mood-scale-4),
			var(--mood-scale-5)
		);
	}
	.swatch--bluesky {
		opacity: 0.5;
		outline: 1px dashed var(--text-faint);
		outline-offset: -1px;
	}
	.swatch--median {
		inline-size: 14px;
		block-size: 2px;
		background: var(--mood-median);
	}
	.mood-seed-note {
		font-size: 11px;
		color: var(--text-muted);
	}
	.mood-status,
	.mood-pending,
	.mood-about {
		font-size: 12px;
		color: var(--text-faint);
	}
	.mood-status strong {
		color: var(--text-strong);
	}
	.mood-selection {
		display: grid;
		gap: 12px;
	}
</style>
