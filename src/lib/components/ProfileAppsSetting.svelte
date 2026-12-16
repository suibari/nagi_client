<script lang="ts">
	import { onMount } from 'svelte';
	import { getPreferences, putPreferences } from '$lib/api/appview';
	import type { OptionalProfileApp, PutPreferencesInput } from '$lib/api/types';
	import { forgetCard } from '$lib/card/cache.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { localText } from '$lib/profile/apps';
	import { myProfile } from '$lib/profile/me.svelte';
	import SettingRow from './SettingRow.svelte';
	import SettingsSection from './SettingsSection.svelte';
	import ToggleSwitch from './ToggleSwitch.svelte';

	/** 使っているアプリの表示の設定（PROFILE-15）と、ほかの開発元のアプリの選択（PROFILE-17）。 */
	let { did }: { did: string } = $props();

	let shown = $state(true);
	let optional = $state<OptionalProfileApp[]>([]);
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
			optional = view.optionalProfileApps ?? [];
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
	const select = (app: OptionalProfileApp, next: boolean) =>
		save(
			`app:${app.id}`,
			{ profileAppSelection: { id: app.id, selected: next } },
			next,
			(value) => {
				app.selected = value;
			},
		);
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
	{#if ready && shown && optional.length}
		<div class="optional">
			<SettingsSection
				title={m.profileAppsOptionalHeading()}
				description={m.profileAppsOptionalHelp()}
				level={3}
			>
				{#each optional as app (app.id)}
					<SettingRow label={localText(app.name)} description={localText(app.description)}>
						{#snippet control({ labelId, descriptionId })}
							<ToggleSwitch
								checked={app.selected}
								labelledby={labelId}
								describedby={descriptionId}
								onchange={(next) => void select(app, next)}
							/>
						{/snippet}
					</SettingRow>
				{/each}
			</SettingsSection>
		</div>
	{/if}
	{#if error}<p class="settings-error" role="alert">{error}</p>{/if}
</div>

<style>
	.profile-apps-setting {
		scroll-margin-block-start: 80px;
	}
	.optional {
		margin-block-start: 16px;
	}
</style>
