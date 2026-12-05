<script lang="ts">
	import { onMount } from 'svelte';
	import SegmentedControl from '$lib/components/SegmentedControl.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import {
		defaultSoundSettings,
		SOUND_EVENTS,
		type SoundChoice,
		type SoundEvent,
		type SoundSettings,
	} from '$lib/sound/settings';
	import { previewSound, saveSoundSettings, soundSettings } from '$lib/sound/sound.svelte';

	// 端末の保存値はマウント後に読む（プリレンダでは既定のOFFを描く）。
	let settings = $state<SoundSettings>(defaultSoundSettings());
	onMount(() => {
		settings = structuredClone($state.snapshot(soundSettings()));
	});

	const choices = $derived([
		{ value: 'effect' as const, label: m.soundChoiceEffect() },
		{ value: 'voice' as const, label: m.soundChoiceVoice() },
		{ value: 'off' as const, label: m.soundChoiceOff() },
	]);
	const labels = $derived<Record<SoundEvent, { label: string; help: string }>>({
		notify: { label: m.soundEventNotify(), help: m.soundEventNotifyHelp() },
		post: { label: m.soundEventPost(), help: m.soundEventPostHelp() },
		react: { label: m.soundEventReact(), help: m.soundEventReactHelp() },
		feed: { label: m.soundEventFeed(), help: m.soundEventFeedHelp() },
	});
	const volumePercent = $derived(Math.round(settings.volume * 100));

	function save() {
		saveSoundSettings($state.snapshot(settings));
	}
	function toggle(enabled: boolean) {
		settings.enabled = enabled;
		save();
	}
	function choose(event: SoundEvent, choice: SoundChoice) {
		settings.events[event] = choice;
		save();
		previewSound(event, choice, settings.volume);
	}
	function changeVolume(event: Event) {
		settings.volume = Number((event.currentTarget as HTMLInputElement).value) / 100;
		save();
		const audible = SOUND_EVENTS.find((key) => settings.events[key] !== 'off');
		if (audible) previewSound(audible, settings.events[audible], settings.volume);
	}
</script>

<SettingsPage title={m.settingsSoundTitle()}>
	<SettingsSection>
		<SettingRow label={m.soundEnabledLabel()} description={m.soundEnabledHelp()}>
			{#snippet control({ labelId, descriptionId })}
				<ToggleSwitch
					checked={settings.enabled}
					labelledby={labelId}
					describedby={descriptionId}
					onchange={toggle}
				/>
			{/snippet}
		</SettingRow>
	</SettingsSection>
	{#if settings.enabled}
		<SettingsSection>
			{#each SOUND_EVENTS as event (event)}
				<SettingRow label={labels[event].label} description={labels[event].help}>
					{#snippet control({ labelId, descriptionId })}
						<div class="sound-choice">
							<button
								type="button"
								class="sound-play"
								aria-label={m.soundPlayLabel({ event: labels[event].label })}
								title={m.soundPlayLabel({ event: labels[event].label })}
								disabled={settings.events[event] === 'off'}
								onclick={() => previewSound(event, settings.events[event], settings.volume)}
								><Icon name="play" size={16} /></button
							>
							<SegmentedControl
								options={choices}
								value={settings.events[event]}
								onchange={(choice) => choose(event, choice)}
								labelledby={labelId}
								describedby={descriptionId}
							/>
						</div>
					{/snippet}
				</SettingRow>
			{/each}
			<SettingRow label={m.soundVolumeLabel()}>
				{#snippet control()}
					<output class="bot-reply-freq-value" for="sound-volume-range">{volumePercent}%</output>
				{/snippet}
				<input
					id="sound-volume-range"
					type="range"
					min="0"
					max="100"
					step="5"
					aria-label={m.soundVolumeLabel()}
					value={volumePercent}
					oninput={(event) =>
						(settings.volume = Number((event.currentTarget as HTMLInputElement).value) / 100)}
					onchange={changeVolume}
					class="bot-reply-freq-slider"
				/>
			</SettingRow>
		</SettingsSection>
	{/if}
</SettingsPage>

<style>
	.sound-choice {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.sound-play {
		display: inline-grid;
		place-items: center;
		flex: none;
		inline-size: 36px;
		block-size: 36px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: transparent;
		color: var(--text-strong);
		cursor: pointer;
	}
	.sound-play:hover:not(:disabled) {
		background: var(--line);
	}
	.sound-play:disabled {
		color: var(--text-faint);
		cursor: default;
	}
	.sound-play:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
