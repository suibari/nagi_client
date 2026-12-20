<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { untrack } from 'svelte';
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
	let loadFailed = $state(false);
	/** 読み込めたDID。今のDIDと一致するまで保存しない（PROFILE-02）。dirty は読み込んだ値との比較なので保存側でも確かめる。 */
	let loadedFor = $state<string | null>(null);
	let requestedFor: string | null = null;
	let loadSeq = 0;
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

	const currentDid = () => $session?.did ?? null;

	// OAuthの復元より先に開かれることがあるので、DIDが決まってから、DIDごとに1回読む。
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
		saved = false;
		try {
			const view = await getPreferences();
			if (!isCurrent()) return;
			currentFreq = view.replyFreq ?? 100;
			currentLength = view.replyLength ?? 'normal';
			draftFreq = currentFreq;
			draftLength = currentLength;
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

	async function save() {
		const did = currentDid();
		if (saving || !dirty || !did || loadedFor !== did) return;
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
			if (currentDid() !== did) return;
			currentFreq = view.replyFreq ?? draftFreq;
			currentLength = view.replyLength ?? draftLength;
			draftFreq = currentFreq;
			draftLength = currentLength;
			saved = true;
		} catch (e) {
			if (currentDid() !== did) return;
			error = e instanceof Error ? e.message : m.botReplySaveFailed();
		} finally {
			if (currentDid() === did) saving = false;
		}
	}
</script>

<SettingsPage title={m.settingsBotReplyTitle()}>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.botReplyLoginRequired()} />
	{:else if !$session || loading}
		<Spinner />
	{:else if loadFailed}
		<div class="settings-actions">
			<p class="settings-error" role="alert">{m.botReplyLoadFailed()}</p>
			<Button variant="secondary" size="sm" onclick={retry}>{m.retry()}</Button>
		</div>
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

	{#if error}
		<p class="settings-error" role="alert">{error}</p>
	{/if}
</SettingsPage>
