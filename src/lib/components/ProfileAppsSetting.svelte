<script lang="ts">
	import { onMount } from 'svelte';
	import { getPreferences, putPreferences } from '$lib/api/appview';
	import type { ProfileAppChoice, PutPreferencesInput } from '$lib/api/types';
	import { forgetCard } from '$lib/card/cache.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { appImage, localText } from '$lib/profile/apps';
	import { myProfile } from '$lib/profile/me.svelte';
	import SettingRow from './SettingRow.svelte';
	import SettingsSection from './SettingsSection.svelte';
	import ToggleSwitch from './ToggleSwitch.svelte';

	/** 使っているアプリの表示の設定。全体とアプリごと（PROFILE-15・PROFILE-17）。 */
	let { did }: { did: string } = $props();

	let shown = $state(true);
	let choices = $state<ProfileAppChoice[]>([]);
	let groups = $derived(
		[
			{
				title: m.profileAppsChoiceHeading(),
				help: m.profileAppsChoiceHelp(),
				apps: choices.filter((app) => !app.optional),
			},
			{
				title: m.profileAppsOptionalHeading(),
				help: m.profileAppsOptionalHelp(),
				apps: choices.filter((app) => app.optional),
			},
		].filter(({ apps }) => apps.length),
	);
	let ready = $state(false);
	// disabled にすると押したスイッチからフォーカスが外れるので、保存中は同じ操作を無視するだけにする。
	const saving = new Set<string>();
	let error = $state('');

	onMount(async () => {
		try {
			const view = await getPreferences();
			if (view.showProfileApps === undefined) {
				error = m.profileAppsSettingUnavailable();
				return;
			}
			shown = view.showProfileApps;
			choices = view.profileAppChoices ?? [];
			ready = true;
		} catch {
			error = m.profileAppsSettingLoadFailed();
		}
	});

	async function save(
		key: string,
		input: PutPreferencesInput,
		next: boolean,
		apply: (value: boolean) => void,
	) {
		if (saving.has(key)) return;
		saving.add(key);
		error = '';
		apply(next);
		try {
			await putPreferences(input);
			forgetCard(did);
			myProfile.refresh();
		} catch {
			apply(!next);
			error = m.profileAppsSettingSaveFailed();
		} finally {
			saving.delete(key);
		}
	}

	const show = (next: boolean) =>
		save('all', { showProfileApps: next }, next, (value) => {
			shown = value;
		});
	const choose = (app: ProfileAppChoice, next: boolean) =>
		save(`app:${app.id}`, { profileAppChoice: { id: app.id, shown: next } }, next, (value) => {
			app.shown = value;
		});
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
					onchange={(next) => void show(next)}
				/>
			{/snippet}
		</SettingRow>
	</SettingsSection>
	{#if ready && shown}
		{#each groups as { title, help, apps } (title)}
			<div class="group">
				<SettingsSection {title} description={help} level={3}>
					{#each apps as app (app.id)}
						<div class="choice">
							<img src={appImage(app.icon)} alt="" width="32" height="32" />
							<SettingRow label={localText(app.name)} description={localText(app.description)}>
								{#snippet control({ labelId, descriptionId })}
									<ToggleSwitch
										checked={app.shown}
										labelledby={labelId}
										describedby={descriptionId}
										onchange={(next) => void choose(app, next)}
									/>
								{/snippet}
							</SettingRow>
						</div>
					{/each}
				</SettingsSection>
			</div>
		{/each}
	{/if}
	{#if error}<p class="settings-error" role="alert">{error}</p>{/if}
</div>

<style>
	.profile-apps-setting {
		scroll-margin-block-start: 80px;
	}
	.group {
		margin-block-start: 16px;
	}
	.choice {
		display: flex;
		align-items: center;
	}
	.choice img {
		flex: none;
		margin-inline-start: 16px;
		/* 透明地に黒のロゴが、ダークテーマで沈まないようにする。 */
		background: #fff;
		border-radius: 8px;
	}
	.choice :global(.setting-row) {
		flex: 1;
		min-inline-size: 0;
	}
</style>
