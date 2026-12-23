<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import BusinessCardCandidate from '$lib/components/BusinessCardCandidate.svelte';
	import { untrack } from 'svelte';
	import { getPreferences, getProfile } from '$lib/api/appview';
	import type { BusinessCardCandidateView, ProfileDetail } from '$lib/api/types';
	import { m, i18n } from '$lib/i18n/i18n.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
	import { adoptFeatureSwitches } from '$lib/preferences/feature-switches';
	import {
		resumeBusinessCard,
		stopBusinessCard,
		type CandidateDecision,
	} from '$lib/card/candidate';

	// PROFILE-25。正本は AppView なので、開くたびに読み直す。
	let loading = $state(true);
	let loadFailed = $state(false);
	/** 旧 AppView は businessCard を返さない。そのときはスイッチを押せなくする。 */
	let unavailable = $state(false);
	let enabled = $state(true);
	let candidate = $state<BusinessCardCandidateView>();
	let profile = $state<ProfileDetail>();
	let loadedFor = $state<string | null>(null);
	let requestedFor: string | null = null;
	let loadSeq = 0;
	let saving = $state(false);
	let error = $state('');
	let status = $state<'paused' | 'resumed' | CandidateDecision>();

	const currentDid = () => $session?.did ?? null;
	const hasCurrentCard = $derived(!!(profile?.tagline || profile?.comment));

	$effect(() => {
		const did = $session?.did ?? null;
		if (!did || did === requestedFor) return;
		requestedFor = did;
		untrack(() => {
			saving = false;
			void load(did);
		});
	});

	async function load(did: string, keepStatus = false) {
		const seq = ++loadSeq;
		const isCurrent = () => seq === loadSeq && currentDid() === did;
		loading = !keepStatus;
		loadFailed = false;
		error = '';
		if (!keepStatus) status = undefined;
		try {
			const [view, page] = await Promise.all([
				getPreferences(),
				getProfile(did, { limit: 1, lang: i18n.locale }),
			]);
			if (!isCurrent()) return;
			const value = view.featureSwitches?.businessCard;
			unavailable = typeof value !== 'boolean';
			enabled = value !== false;
			candidate = view.businessCardCandidate;
			profile = page.profile;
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
		status = undefined;
		try {
			const view = next ? await resumeBusinessCard(did) : (await stopBusinessCard(did)).view;
			if (currentDid() !== did) return;
			enabled = view.featureSwitches?.businessCard ?? next;
			candidate = view.businessCardCandidate;
			status = enabled ? 'resumed' : 'paused';
			// 止めたら名刺とひとことが消えるので、プロフィールを読み直す。
			if (!enabled) void load(did, true);
		} catch {
			if (currentDid() !== did) return;
			enabled = previous;
			error = m.cardSettingsSaveFailed();
		} finally {
			if (currentDid() === did) saving = false;
		}
	}

	function onDecided(decision: CandidateDecision) {
		const did = currentDid();
		status = decision;
		if (decision === 'stopped') enabled = false;
		candidate = undefined;
		if (did) void load(did, true);
	}

	const statusText = (value: NonNullable<typeof status>) => {
		switch (value) {
			case 'paused':
				return m.cardSettingsPausedStatus();
			case 'resumed':
				return m.cardSettingsResumedStatus();
			case 'accepted':
				return m.cardSettingsAcceptedStatus();
			case 'stopped':
				return m.cardSettingsStoppedStatus();
			case 'replaced':
				return m.cardSettingsReplacedStatus();
		}
	};
</script>

<SettingsPage title={m.settingsCardTitle()}>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.cardSettingsLoginRequired()} />
	{:else if !$session || loading}
		<Spinner />
	{:else if loadFailed}
		<div class="settings-actions">
			<p class="settings-error" role="alert">{m.cardSettingsLoadFailed()}</p>
			<Button variant="secondary" size="sm" onclick={retry}>{m.retry()}</Button>
		</div>
	{:else}
		<SettingsSection description={m.cardSettingsHelp()}>
			<SettingRow label={m.cardSettingsLabel()} description={m.cardSettingsSwitchHelp()}>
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
			<p class="settings-status">{m.cardSettingsUnavailable()}</p>
		{:else if status}
			<p class="settings-status" role="status">{statusText(status)}</p>
		{/if}
		{#if !unavailable && enabled}
			<SettingsSection title={m.cardSettingsCandidateHeading()}>
				{#if candidate && profile}
					<SettingRow>
						<div class="card-settings-candidate">
							<BusinessCardCandidate {candidate} {profile} {hasCurrentCard} ondecided={onDecided} />
						</div>
					</SettingRow>
				{:else}
					<SettingRow description={m.cardSettingsNoCandidate()} />
				{/if}
			</SettingsSection>
		{/if}
		<SettingsSection title={m.cardSettingsNotesHeading()} plain>
			<ul class="card-settings-notes">
				<li>{m.cardSettingsNoteKeep()}</li>
				<li>{m.cardSettingsNoteLatest()}</li>
				<li>{m.cardSettingsNoteResume()}</li>
			</ul>
		</SettingsSection>
	{/if}

	{#if error}
		<p class="settings-error" role="alert">{error}</p>
	{/if}
</SettingsPage>

<style>
	.card-settings-candidate {
		max-inline-size: 30rem;
	}
	.card-settings-notes {
		display: grid;
		gap: 0.5rem;
		margin: 0;
		padding-inline-start: 1.25rem;
		color: var(--text-muted);
		font-size: 0.9rem;
		line-height: 1.6;
	}
</style>
