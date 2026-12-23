<script lang="ts">
	import { errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import ServiceStatusLink from '$lib/components/ServiceStatusLink.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import SettingsCategoryCard from '$lib/components/SettingsCategoryCard.svelte';
	import PreferencesSyncNotice from '$lib/components/PreferencesSyncNotice.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { registeredAccounts } from '$lib/oauth/accounts.svelte';
	import {
		accountSwitchFailure,
		addAccount,
		chooseAccount,
		logOutCurrent,
	} from '$lib/oauth/account-actions';
	import { forgetAccount, session } from '$lib/oauth/session.svelte';
	import { welcomeTutorial } from '$lib/onboarding/tutorial.svelte';

	// AUTH-11。左メニューのアカウント欄が出ないスマホ・狭い画面でも切り替えられるようにする。
	const currentDid = $derived($session?.did);
	const accounts = $derived([
		...registeredAccounts.list.filter((account) => account.did === currentDid),
		...registeredAccounts.list.filter((account) => account.did !== currentDid),
	]);
	let switchFailure = $state<ErrorText>('');
	const removable = $derived(accounts.some((account) => account.did !== currentDid));

	async function choose(did: string) {
		switchFailure = '';
		try {
			await chooseAccount(did);
		} catch (error) {
			switchFailure = accountSwitchFailure(error);
		}
	}
</script>

<section class="settings-page">
	<PageHeader title={m.navSettings()} />
	<PreferencesSyncNotice />
	<div class="settings-groups">
		<section class="settings-group" aria-labelledby="settings-account-heading">
			<h2 id="settings-account-heading">{m.settingsGroupAccount()}</h2>
			<div class="settings-categories">
				<SettingsCategoryCard
					href="/settings/profile"
					icon="profile"
					title={m.settingsProfileTitle()}
					description={m.settingsProfileDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/data-storage"
					icon="shield"
					title={m.settingsDataStorageTitle()}
					description={m.settingsDataStorageDescription()}
				/>
			</div>
		</section>

		<section class="settings-group" aria-labelledby="settings-experience-heading">
			<h2 id="settings-experience-heading">{m.settingsGroupExperience()}</h2>
			<div class="settings-categories">
				<SettingsCategoryCard
					href="/settings/appearance"
					icon="sun"
					title={m.settingsAppearanceTitle()}
					description={m.settingsAppearanceDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/sound"
					icon="sound"
					title={m.settingsSoundTitle()}
					description={m.settingsSoundDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/language"
					icon="language"
					title={m.settingsLanguageTitle()}
					description={m.settingsLanguageDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/notifications"
					icon="bell"
					title={m.settingsNotificationsTitle()}
					description={m.settingsNotificationsDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/feed-tabs"
					icon="text"
					title={m.settingsFeedTabsTitle()}
					description={m.settingsFeedTabsDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/home-list"
					icon="home"
					title={m.settingsHomeListTitle()}
					description={m.settingsHomeListDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/bluesky-bridge"
					icon="bluesky"
					title={m.settingsBridgeTitle()}
					description={m.settingsBridgeDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/tags"
					icon="hash"
					title={m.settingsTagsTitle()}
					description={m.settingsTagsDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/mute"
					icon="hide"
					title={m.settingsMuteTitle()}
					description={m.settingsMuteDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/moderation"
					icon="warning"
					title={m.settingsModerationTitle()}
					description={m.settingsModerationDescription()}
				/>
			</div>
		</section>

		<section class="settings-group" aria-labelledby="settings-bot-heading">
			<h2 id="settings-bot-heading">{m.settingsGroupBot()}</h2>
			<div class="settings-categories">
				<SettingsCategoryCard
					href="/settings/bot-name"
					icon="bot"
					title={m.settingsBotNameTitle()}
					description={m.settingsBotNameDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/bot-reply"
					icon="reply"
					title={m.settingsBotReplyTitle()}
					description={m.settingsBotReplyDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/activity-analysis"
					icon="draft"
					title={m.settingsActivityAnalysisTitle()}
					description={m.settingsActivityAnalysisDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/bot-automation"
					icon="star"
					title={m.settingsBotAutomationTitle()}
					description={m.settingsBotAutomationDescription()}
				/>
				<SettingsCategoryCard
					href="/settings/business-card"
					icon="profile"
					title={m.settingsBusinessCardTitle()}
					description={m.settingsBusinessCardDescription()}
				/>
			</div>
		</section>

		<section class="settings-group" aria-labelledby="settings-publishing-heading">
			<h2 id="settings-publishing-heading">{m.settingsGroupPublishing()}</h2>
			<div class="settings-categories">
				<SettingsCategoryCard
					href="/settings/crosspost"
					icon="send"
					title={m.settingsExternalPublishingTitle()}
					description={m.settingsExternalPublishingDescription()}
				/>
			</div>
		</section>

		<section class="settings-group" aria-labelledby="settings-nagi-heading">
			<h2 id="settings-nagi-heading">{m.settingsGroupNagi()}</h2>
			<div class="settings-categories">
				<SettingsCategoryCard
					href="/settings/announcements"
					icon="megaphone"
					title={m.announcementsTitle()}
					description={m.settingsAnnouncementsDescription()}
				/>
				<SettingsCategoryCard
					href="/about"
					icon="info"
					title={m.settingsAboutTitle()}
					description={m.settingsAboutDescription()}
				/>
				{#if $session}
					<SettingsCategoryCard
						icon="sprout"
						title={m.tutorialTitle()}
						description={m.settingsTutorialDescription()}
						onclick={() => welcomeTutorial.show()}
					/>
				{/if}
			</div>
		</section>

		<section
			class="settings-group settings-account-actions"
			aria-labelledby="settings-actions-heading"
		>
			<h2 id="settings-actions-heading">{m.settingsGroupAccountActions()}</h2>
			<div class="settings-categories">
				{#each accounts as account (account.did)}
					{@const current = account.did === currentDid}
					{@const name = account.displayName || account.handle || m.meFallback()}
					<div class="settings-account-row">
						<button
							type="button"
							class="settings-category settings-account-choice"
							aria-current={current ? 'true' : undefined}
							onclick={() => void choose(account.did)}
						>
							<Avatar actor={account} size="small" />
							<span class="settings-category-copy"
								><strong>{name}</strong><small>@{account.handle ?? account.did}</small></span
							>
							{#if current}<span class="settings-account-current"
									><Icon name="check" size={18} /><span class="visually-hidden"
										>{m.accountCurrent()}</span
									></span
								>{/if}
						</button>
						{#if !current}<button
								type="button"
								class="settings-account-forget"
								aria-label={m.accountForgetAria({ name })}
								aria-describedby="settings-account-forget-note"
								onclick={() => void forgetAccount(account.did)}>{m.accountForget()}</button
							>{/if}
					</div>
				{/each}
				{#if removable}<p id="settings-account-forget-note" class="settings-account-note">
						{m.accountForgetNote()}
					</p>{/if}
				{#if switchFailure}<p class="settings-account-error" role="alert">
						{errorTextMessage(switchFailure)}
					</p>
					<ServiceStatusLink failure={switchFailure} />{/if}
				<SettingsCategoryCard
					icon="plus"
					title={m.addAccount()}
					description={m.addAccountDescription()}
					variant="account"
					onclick={() => void addAccount()}
				/>
				<SettingsCategoryCard
					icon="logout"
					title={m.signOut()}
					description={m.signOutDescription()}
					variant="account"
					onclick={() => void logOutCurrent()}
				/>
				<SettingsCategoryCard
					href="/settings/delete-data"
					icon="trash"
					title={m.settingsDeleteTitle()}
					description={m.settingsDeleteDescription()}
					variant="account"
					danger
				/>
			</div>
		</section>
	</div>
</section>

<style>
	/* 行全体が選ぶボタンなので、削除は入れ子にせず横に並べる（AUTH-11）。 */
	.settings-account-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: stretch;
	}
	.settings-account-row + .settings-account-row,
	.settings-account-row + :global(.settings-category),
	.settings-account-note + :global(.settings-category) {
		border-top: 1px solid var(--line);
	}
	.settings-account-choice {
		grid-template-columns: 28px minmax(0, 1fr) auto;
	}
	.settings-account-forget {
		padding: 0 16px;
		color: var(--text-muted);
		background: transparent;
		border: 0;
		font: inherit;
		font-size: 0.8rem;
		white-space: nowrap;
		cursor: pointer;
	}
	.settings-account-forget:hover {
		color: var(--text);
		background: var(--bg-inset);
	}
	.settings-account-forget:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
	}
	.settings-account-note {
		margin: 0;
		padding: 0 16px 10px;
		color: var(--text-muted);
		font-size: 0.75rem;
		line-height: 1.5;
	}
	.settings-account-choice .settings-account-current {
		display: grid;
		color: var(--accent);
	}
	.settings-account-error {
		margin: 0;
		padding: 8px 16px;
		font-size: 0.8rem;
		color: var(--danger);
	}
</style>
