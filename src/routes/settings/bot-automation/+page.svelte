<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { untrack } from 'svelte';
	import { getPreferences, putPreferences } from '$lib/api/appview';
	import type { FeatureSwitches } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
	import { adoptFeatureSwitches } from '$lib/preferences/feature-switches';
	import { BOT_AUTOMATION_SECTIONS, type BotAutomationSwitch } from './switches';

	// PROFILE-23。正本は AppView なので、開くたびに読み直す。
	let loading = $state(true);
	let loadFailed = $state(false);
	let values = $state<Partial<Record<BotAutomationSwitch, boolean>>>({});
	let loadedFor = $state<string | null>(null);
	let requestedFor: string | null = null;
	let loadSeq = 0;
	let saving = $state<BotAutomationSwitch | null>(null);
	let error = $state('');

	const currentDid = () => $session?.did ?? null;
	/** 旧 AppView は返さない。そのスイッチは押せなくする。 */
	const available = (key: BotAutomationSwitch) => typeof values[key] === 'boolean';
	const anyUnavailable = $derived(
		BOT_AUTOMATION_SECTIONS.some((section) => section.items.some((item) => !available(item.key))),
	);

	$effect(() => {
		const did = $session?.did ?? null;
		if (!did || did === requestedFor) return;
		requestedFor = did;
		untrack(() => {
			saving = null;
			void load(did);
		});
	});

	function pick(view: { featureSwitches?: Partial<FeatureSwitches> }) {
		const next: Partial<Record<BotAutomationSwitch, boolean>> = {};
		for (const section of BOT_AUTOMATION_SECTIONS)
			for (const { key } of section.items) {
				const value = view.featureSwitches?.[key];
				if (typeof value === 'boolean') next[key] = value;
			}
		return next;
	}

	async function load(did: string) {
		const seq = ++loadSeq;
		const isCurrent = () => seq === loadSeq && currentDid() === did;
		loading = true;
		loadFailed = false;
		loadedFor = null;
		error = '';
		try {
			const view = await getPreferences();
			if (!isCurrent()) return;
			values = pick(view);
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

	async function toggle(key: BotAutomationSwitch, next: boolean) {
		const did = currentDid();
		if (saving || !available(key) || !did || loadedFor !== did) return;
		const previous = values[key];
		values[key] = next;
		saving = key;
		error = '';
		try {
			const view = await putPreferences({ featureSwitches: { [key]: next } });
			if (currentDid() !== did) return;
			adoptFeatureSwitches(view);
			values = { ...values, ...pick(view) };
		} catch {
			if (currentDid() !== did) return;
			values[key] = previous;
			error = m.botAutomationSaveFailed();
		} finally {
			if (currentDid() === did) saving = null;
		}
	}
</script>

<SettingsPage title={m.settingsBotAutomationTitle()}>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.botAutomationLoginRequired()} />
	{:else if !$session || loading}
		<Spinner />
	{:else if loadFailed}
		<div class="settings-actions">
			<p class="settings-error" role="alert">{m.botAutomationLoadFailed()}</p>
			<Button variant="secondary" size="sm" onclick={retry}>{m.retry()}</Button>
		</div>
	{:else}
		<p class="settings-status">{m.botAutomationHelp()}</p>
		{#each BOT_AUTOMATION_SECTIONS as section (section.id)}
			<SettingsSection title={section.title()}>
				{#each section.items as item (item.key)}
					<SettingRow label={item.label()} description={item.description()}>
						{#snippet control({ labelId, descriptionId })}
							<ToggleSwitch
								checked={available(item.key) && values[item.key] !== false}
								labelledby={labelId}
								describedby={descriptionId}
								disabled={!available(item.key) || saving !== null}
								onchange={(next) => void toggle(item.key, next)}
							/>
						{/snippet}
					</SettingRow>
				{/each}
			</SettingsSection>
		{/each}
		{#if anyUnavailable}
			<p class="settings-status">{m.botAutomationUnavailable()}</p>
		{/if}
	{/if}

	{#if error}
		<p class="settings-error" role="alert">{error}</p>
	{/if}
</SettingsPage>
