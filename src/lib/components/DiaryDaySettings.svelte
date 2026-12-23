<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { untrack } from 'svelte';
	import { putPreferences } from '$lib/api/appview';
	import type { DiaryDayPreferences } from '$lib/api/types';
	import { deviceTimezone } from '$lib/diary/timezone';
	import { dateLocale, m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';

	// PROFILE-24。設定は親の画面が読んで渡す。
	let {
		did,
		initial,
		onsaved,
	}: {
		/** 設定を読み込めたDID。今のDIDと一致するまで保存しない（DIARY-03）。 */
		did: string;
		/** 旧 AppView は diaryDay を返さない。そのときは項目を出さない。 */
		initial: DiaryDayPreferences | undefined;
		onsaved?: (next: DiaryDayPreferences | undefined) => void;
	} = $props();

	/** 選べる区切り（夕方から翌朝の順）。AppView の DIARY_DAY_START_HOURS と同じ。 */
	const START_HOURS = [18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6];
	const DEFAULT_START_HOUR = 22;
	const AUTO = 'auto';

	let saving = $state(false);
	let error = $state('');
	let saved = $state(false);
	// 親は DID が変わると部品ごと作り直すので、最初の値だけを受け取る。
	const first = untrack(() => initial);
	let prefs = $state<DiaryDayPreferences | undefined>(first);
	let draftZone = $state(first?.manualTimezone ?? AUTO);
	let draftHour = $state(first?.startHour ?? DEFAULT_START_HOUR);

	const device = deviceTimezone();
	const savedZone = $derived(prefs?.manualTimezone ?? AUTO);
	const dirty = $derived(
		Boolean(prefs) && (draftZone !== savedZone || draftHour !== prefs?.startHour),
	);

	/** 選べるタイムゾーン。今の値が一覧に無くても選択肢に残す。 */
	const zones = $derived.by(() => {
		let list: string[] = [];
		try {
			list = Intl.supportedValuesOf('timeZone');
		} catch {
			list = [];
		}
		const extra = [prefs?.manualTimezone, prefs?.current.timezone, device].filter(
			(zone): zone is string => Boolean(zone) && !list.includes(zone!),
		);
		return [...new Set([...extra, ...list])].sort();
	});

	const timeLabel = (hour: number) =>
		new Date(2000, 0, 1, hour).toLocaleTimeString(dateLocale(), {
			hour: '2-digit',
			minute: '2-digit',
		});
	const hourOption = (hour: number) => {
		const time = timeLabel(hour);
		if (hour === DEFAULT_START_HOUR) return m.diaryDayHourDefault({ time });
		return hour < 12 ? m.diaryDayHourNextDay({ time }) : time;
	};
	const longDate = (value: string) =>
		new Date(`${value}T12:00:00`).toLocaleDateString(dateLocale(), {
			month: 'long',
			day: 'numeric',
		});

	/**
	 * 「◯月◯日の日記から反映されます」。予約中の変更があればその日。保存した直後は、
	 * 今開いている日から有効になった場合もその日を出す（まだその日の日記は書かれていない）。
	 */
	const effectiveFrom = $derived(
		prefs?.pending?.effectiveFrom ?? (saved ? prefs?.current.effectiveFrom : undefined),
	);

	function apply(next: DiaryDayPreferences | undefined) {
		prefs = next;
		draftZone = next?.manualTimezone ?? AUTO;
		draftHour = next?.startHour ?? DEFAULT_START_HOUR;
	}

	const currentDid = () => $session?.did ?? null;

	async function save() {
		if (saving || !dirty || currentDid() !== did) return;
		saving = true;
		error = '';
		saved = false;
		try {
			const view = await putPreferences({
				diaryDay: {
					timezone: draftZone === AUTO ? null : draftZone,
					startHour: draftHour,
				},
				// 自動に戻したときは、この端末の値もすぐ伝える（次に開くのを待たない）。
				...(draftZone === AUTO && device ? { detectedTimezone: device } : {}),
			});
			if (currentDid() !== did) return;
			apply(view.diaryDay);
			onsaved?.(view.diaryDay);
			saved = true;
		} catch (e) {
			if (currentDid() !== did) return;
			error = e instanceof Error ? e.message : m.diaryDaySaveFailed();
		} finally {
			if (currentDid() === did) saving = false;
		}
	}
</script>

{#if !prefs}
	<SettingsSection title={m.settingsBotDiaryDayTitle()} plain>
		<p class="settings-status">{m.diaryDayUnavailable()}</p>
	</SettingsSection>
{:else}
	<SettingsSection title={m.settingsBotDiaryDayTitle()} description={m.diaryDayHelp()}>
		<SettingRow label={m.diaryDayTimezoneLabel()} description={m.diaryDayTimezoneHelp()}>
			{#snippet control({ labelId, descriptionId })}
				<select
					class="settings-select"
					bind:value={draftZone}
					disabled={saving}
					aria-labelledby={labelId}
					aria-describedby={descriptionId}
				>
					<option value={AUTO}
						>{device
							? m.diaryDayTimezoneAuto({ zone: device })
							: m.diaryDayTimezoneAutoUnknown()}</option
					>
					{#each zones as zone (zone)}<option value={zone}>{zone}</option>{/each}
				</select>
			{/snippet}
		</SettingRow>
		<SettingRow label={m.diaryDayStartHourLabel()} description={m.diaryDayStartHourHelp()}>
			{#snippet control({ labelId, descriptionId })}
				<select
					class="settings-select"
					bind:value={draftHour}
					disabled={saving}
					aria-labelledby={labelId}
					aria-describedby={descriptionId}
				>
					{#each START_HOURS as hour (hour)}<option value={hour}>{hourOption(hour)}</option>{/each}
				</select>
			{/snippet}
		</SettingRow>
	</SettingsSection>
	<p class="diary-day-current">
		{m.diaryDayCurrent({
			zone: prefs.current.timezone,
			time: timeLabel(prefs.current.startHour),
		})}
		{#if effectiveFrom}
			{m.diaryDayEffectiveFrom({ date: longDate(effectiveFrom) })}
		{/if}
	</p>
	<div class="settings-actions">
		<Button variant="primary" disabled={!dirty || saving} onclick={() => void save()}>
			{saving ? m.diaryDaySaving() : m.save()}
		</Button>
		{#if saved && !dirty}
			<p class="settings-status" role="status">{m.diaryDaySaved()}</p>
		{/if}
	</div>
	{#if error}
		<p class="settings-error" role="alert">{error}</p>
	{/if}
{/if}

<style>
	.diary-day-current {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.85rem;
		line-height: 1.6;
	}
</style>
