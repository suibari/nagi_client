<script lang="ts">
	import { onMount } from 'svelte';
	import { getPreferences, putPreferences } from '$lib/api/appview';
	import { forgetCard } from '$lib/card/cache.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { myProfile } from '$lib/profile/me.svelte';
	import SettingRow from './SettingRow.svelte';
	import SettingsSection from './SettingsSection.svelte';
	import ToggleSwitch from './ToggleSwitch.svelte';

	/** 使っているアプリを表示するかのスイッチ（PROFILE-15）。 */
	let { did }: { did: string } = $props();

	let shown = $state(true);
	let ready = $state(false);
	let saving = false;
	let error = $state('');

	onMount(async () => {
		try {
			const view = await getPreferences();
			if (view.showProfileApps === undefined) {
				error = m.profileAppsSettingUnavailable();
				return;
			}
			shown = view.showProfileApps;
			ready = true;
		} catch {
			error = m.profileAppsSettingLoadFailed();
		}
	});

	async function change(next: boolean) {
		// disabled にすると押したスイッチからフォーカスが外れるので、保存中は無視するだけにする。
		if (saving) return;
		saving = true;
		error = '';
		shown = next;
		try {
			await putPreferences({ showProfileApps: next });
			forgetCard(did);
			myProfile.refresh();
		} catch {
			shown = !next;
			error = m.profileAppsSettingSaveFailed();
		} finally {
			saving = false;
		}
	}
</script>

<div id="apps" class="profile-apps-setting">
	<SettingsSection title={m.profileAppsHeading()}>
		<SettingRow label={m.profileAppsSettingLabel()} description={m.profileAppsSettingHelp()}>
			{#snippet control({ labelId, descriptionId })}
				<ToggleSwitch
					checked={ready && shown}
					labelledby={labelId}
					describedby={descriptionId}
					disabled={!ready}
					onchange={(next) => void change(next)}
				/>
			{/snippet}
		</SettingRow>
	</SettingsSection>
	{#if error}<p class="settings-error" role="alert">{error}</p>{/if}
</div>

<style>
	.profile-apps-setting {
		scroll-margin-block-start: 80px;
	}
</style>
