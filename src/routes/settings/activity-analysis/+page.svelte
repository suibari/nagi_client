<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { untrack } from 'svelte';
	import { getPreferences, putPreferences } from '$lib/api/appview';
	import { m } from '$lib/i18n/i18n.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import DiaryDaySettings from '$lib/components/DiaryDaySettings.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
	import { adoptFeatureSwitches } from '$lib/preferences/feature-switches';
	import { privateStorage } from '$lib/private-space/state.svelte';
	import type { DiaryDayPreferences } from '$lib/api/types';

	// PROFILE-22。止めるかどうかの正本は AppView なので、開くたびに読み直す。
	let loading = $state(true);
	let loadFailed = $state(false);
	/** 旧 AppView は featureSwitches を返さない。そのときはスイッチを押せなくする。 */
	let unavailable = $state(false);
	let enabled = $state(true);
	let diaryDay = $state<DiaryDayPreferences>();
	let loadedFor = $state<string | null>(null);
	let requestedFor: string | null = null;
	let loadSeq = 0;
	let saving = $state(false);
	let error = $state('');
	let changed = $state(false);

	const currentDid = () => $session?.did ?? null;

	$effect(() => {
		const did = $session?.did ?? null;
		if (!did || did === requestedFor) return;
		requestedFor = did;
		untrack(() => {
			saving = false;
			void load(did);
		});
	});

	async function load(did: string) {
		const seq = ++loadSeq;
		const isCurrent = () => seq === loadSeq && currentDid() === did;
		loading = true;
		loadFailed = false;
		loadedFor = null;
		error = '';
		changed = false;
		try {
			const view = await getPreferences();
			if (!isCurrent()) return;
			const value = view.featureSwitches?.activityAnalysis;
			unavailable = typeof value !== 'boolean';
			enabled = value !== false;
			diaryDay = view.diaryDay;
			adoptFeatureSwitches(view);
			loadedFor = did;
		} catch {
			if (isCurrent()) loadFailed = true;
		} finally {
			if (isCurrent()) loading = false;
		}
	}

	function retry() {
		const did = currentDid();
		if (did) void load(did);
	}

	async function toggle(next: boolean) {
		const did = currentDid();
		if (saving || unavailable || !did || loadedFor !== did) return;
		const previous = enabled;
		enabled = next;
		saving = true;
		error = '';
		changed = false;
		try {
			const view = await putPreferences({ featureSwitches: { activityAnalysis: next } });
			if (currentDid() !== did) return;
			adoptFeatureSwitches(view);
			enabled = view.featureSwitches?.activityAnalysis ?? next;
			if (view.diaryDay) diaryDay = view.diaryDay;
			changed = true;
		} catch {
			if (currentDid() !== did) return;
			enabled = previous;
			error = m.activityAnalysisSaveFailed();
		} finally {
			if (currentDid() === did) saving = false;
		}
	}
</script>

<SettingsPage title={m.settingsActivityAnalysisTitle()}>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.activityAnalysisLoginRequired()} />
	{:else if !$session || loading}
		<Spinner />
	{:else if loadFailed}
		<div class="settings-actions">
			<p class="settings-error" role="alert">{m.activityAnalysisLoadFailed()}</p>
			<Button variant="secondary" size="sm" onclick={retry}>{m.retry()}</Button>
		</div>
	{:else}
		<SettingsSection description={m.activityAnalysisHelp()}>
			<SettingRow label={m.activityAnalysisLabel()} description={m.activityAnalysisSwitchHelp()}>
				{#snippet control({ labelId, descriptionId })}
					<ToggleSwitch
						checked={!unavailable && enabled}
						labelledby={labelId}
						describedby={descriptionId}
						disabled={unavailable || saving}
						onchange={(next) => void toggle(next)}
					/>
				{/snippet}
			</SettingRow>
		</SettingsSection>
		{#if unavailable}
			<p class="settings-status">{m.activityAnalysisUnavailable()}</p>
		{:else if changed}
			<p class="settings-status" role="status">
				{enabled ? m.activityAnalysisResumedStatus() : m.activityAnalysisPausedStatus()}
			</p>
		{/if}
		{#if loadedFor && privateStorage.settingsInSpace(loadedFor) && privateStorage.bundledPausePeriods > 0}
			<p class="settings-status">
				{m.activityAnalysisPausesBundled({ count: privateStorage.bundledPausePeriods })}
			</p>
		{/if}
		{#if enabled && loadedFor}
			<!-- アカウントが変わったら下書きを持ち越さない。 -->
			{#key loadedFor}
				<DiaryDaySettings
					did={loadedFor}
					initial={diaryDay}
					onsaved={(next) => (diaryDay = next)}
				/>
			{/key}
		{/if}
		<SettingsSection title={m.activityAnalysisNotesHeading()} plain>
			<ul class="activity-analysis-notes">
				<li>{m.activityAnalysisNotePosts()}</li>
				<li>{m.activityAnalysisNoteRecords()}</li>
				<li>{m.activityAnalysisNoteBridge()}</li>
				<li>{m.activityAnalysisNoteBluesky()}</li>
			</ul>
		</SettingsSection>
	{/if}

	{#if error}
		<p class="settings-error" role="alert">{error}</p>
	{/if}
</SettingsPage>

<style>
	.activity-analysis-notes {
		display: grid;
		gap: 0.5rem;
		margin: 0;
		padding-inline-start: 1.25rem;
		color: var(--text-muted);
		font-size: 0.9rem;
		line-height: 1.6;
	}
</style>
