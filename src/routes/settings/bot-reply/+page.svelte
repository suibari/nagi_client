<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { onMount } from 'svelte';
	import { getPreferences, putPreferences } from '$lib/api/appview';
	import type { NagiReplyLength, PutPreferencesInput } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import SegmentedControl from '$lib/components/SegmentedControl.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';

	let loading = $state(true);
	let saving = $state(false);
	let error = $state('');
	let saved = $state(false);

	/** サーバに保存されている値。旧 AppView は replyLength を返さないので normal とみなす（PROFILE-02）。 */
	let currentFreq = $state(100);
	let draftFreq = $state(100);
	let currentLength = $state<NagiReplyLength>('normal');
	let draftLength = $state<NagiReplyLength>('normal');

	let dirty = $derived(draftFreq !== currentFreq || draftLength !== currentLength);

	const lengthOptions = $derived([
		{ value: 'short' as const, label: m.botReplyLengthShort() },
		{ value: 'normal' as const, label: m.botReplyLengthNormal() },
		{ value: 'long' as const, label: m.botReplyLengthLong() },
	]);

	onMount(async () => {
		if (!$session) {
			loading = false;
			return;
		}
		try {
			const view = await getPreferences();
			currentFreq = view.replyFreq ?? 100;
			currentLength = view.replyLength ?? 'normal';
			draftFreq = currentFreq;
			draftLength = currentLength;
		} catch (e) {
			error = e instanceof Error ? e.message : m.botReplyLoadFailed();
		} finally {
			loading = false;
		}
	});

	async function save() {
		if (saving || !dirty) return;
		saving = true;
		error = '';
		saved = false;
		// 別の端末で変えた値を古い値で上書きしないよう、変えた項目だけを送る。
		const input: PutPreferencesInput = {
			...(draftFreq !== currentFreq ? { replyFreq: draftFreq } : {}),
			...(draftLength !== currentLength ? { replyLength: draftLength } : {}),
		};
		try {
			const view = await putPreferences(input);
			currentFreq = view.replyFreq ?? draftFreq;
			currentLength = view.replyLength ?? draftLength;
			draftFreq = currentFreq;
			draftLength = currentLength;
			saved = true;
		} catch (e) {
			error = e instanceof Error ? e.message : m.botReplySaveFailed();
		} finally {
			saving = false;
		}
	}
</script>

<SettingsPage title={m.settingsBotReplyTitle()}>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.botReplyLoginRequired()} />
	{:else if $session}
		{#if loading}
			<Spinner />
		{:else}
			<SettingsSection>
				<SettingRow label={m.botReplyFreqLabel()} description={m.botReplyFreqHelp()}>
					{#snippet control()}
						<output class="bot-reply-freq-value" for="bot-reply-freq-range">{draftFreq}%</output>
					{/snippet}
					<input
						id="bot-reply-freq-range"
						type="range"
						min="0"
						max="100"
						step="1"
						aria-label={m.botReplyFreqLabel()}
						bind:value={draftFreq}
						disabled={saving}
						class="bot-reply-freq-slider"
					/>
					<div class="bot-reply-freq-labels" aria-hidden="true">
						<span>0%</span>
						<span>50%</span>
						<span>100%</span>
					</div>
				</SettingRow>
				<SettingRow label={m.botReplyLengthLabel()} description={m.botReplyLengthHelp()}>
					{#snippet control({ labelId, descriptionId })}
						<SegmentedControl
							options={lengthOptions}
							value={draftLength}
							onchange={(value) => (draftLength = value)}
							labelledby={labelId}
							describedby={descriptionId}
						/>
					{/snippet}
				</SettingRow>
			</SettingsSection>
			<div class="settings-actions">
				<Button variant="primary" disabled={!dirty || saving} onclick={() => void save()}>
					{saving ? m.botReplyFreqSaving() : m.save()}
				</Button>
				{#if saved && !dirty}
					<p class="settings-status" role="status">{m.botReplyFreqSaved()}</p>
				{/if}
			</div>
		{/if}
	{/if}

	{#if error}
		<p class="settings-error" role="alert">{error}</p>
	{/if}
</SettingsPage>
