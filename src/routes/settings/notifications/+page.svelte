<script lang="ts">
	import { notifyReauthFailure } from '$lib/oauth/reauthorize-failure';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { onMount, untrack } from 'svelte';
	import { getPreferences, putPreferences } from '$lib/api/appview';
	import type { NotificationPreferenceCategory, NotificationPreferences } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { oauthReady, session, setOAuthReturnTo, signIn } from '$lib/oauth/session.svelte';
	import { grantedOptIns } from '$lib/optin/scope-optin';
	import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import {
		pushState,
		refreshPushState,
		enablePush,
		disablePush,
		needsStandaloneForPush,
		type PushError,
	} from '$lib/notifications/push.svelte';
	import {
		BLUESKY_PUSH_CATEGORIES,
		NOTIFICATION_PREFERENCE_GROUPS,
		isBlueskyPushEnabled,
		isNotificationCategoryEnabled,
		withBlueskyPush,
		withNotificationCategory,
		type BlueskyPushCategory,
	} from '$lib/notifications/preferences';
	import { hasBlueskyViewScope } from '$lib/optin/scope-optin';

	let needsStandalone = $state(false);
	let reauthBusy = $state(false);

	// 通知する内容（種別ごとのオン・オフ）。判定は AppView が通知欄・未読数・プッシュの
	// すべてで行うので、ここは読み書きだけ。端末ごとではなくアカウントの設定。
	let notificationPreferences = $state<NotificationPreferences>({});
	let preferencesLoading = $state(true);
	let preferencesLoadFailed = $state(false);
	/** 読み込みに成功したDID。これと今のDIDが一致するまで保存しない（未取得の既定値で上書きしないため）。 */
	let preferencesLoadedFor = $state<string | null>(null);
	/** 読み込みを始めたDID。DIDごとに1回だけ読む。 */
	let preferencesRequestedFor: string | null = null;
	let preferencesLoadSeq = 0;
	let preferencesSaving = $state(false);
	let preferencesSaveFailed = $state(false);

	const groupTitle = {
		people: () => m.notifPrefGroupPeople(),
		bot: () => m.notifPrefGroupBot(),
		other: () => m.notifPrefGroupOther(),
	} as const;

	const categoryLabel: Record<
		Exclude<NotificationPreferenceCategory, BlueskyPushCategory>,
		() => string
	> = {
		reply: () => m.notifPrefReply(),
		mention: () => m.notifPrefMention(),
		reaction: () => m.notifPrefReaction(),
		botInteraction: () => m.notifPrefBotInteraction(),
		diary: () => m.notifPrefDiary(),
		analysis: () => m.notifPrefAnalysis(),
		chronicle: () => m.notifPrefChronicle(),
		mood: () => m.notifPrefMood(),
		gift: () => m.notifPrefGift(),
		seasonal: () => m.notifPrefSeasonal(),
		announcement: () => m.notifPrefAnnouncement(),
		homeDigest: () => m.notifPrefHomeDigest(),
	};
	const categoryNote: Partial<Record<NotificationPreferenceCategory, () => string>> = {
		botInteraction: () => m.notifPrefBotInteractionNote(),
		announcement: () => m.notifPrefAnnouncementNote(),
		homeDigest: () => m.notifPrefHomeDigestNote(),
	};
	const blueskyLabel: Record<BlueskyPushCategory, () => string> = {
		blueskyReply: () => m.notifPrefReply(),
		blueskyMention: () => m.notifPrefMention(),
		blueskyQuote: () => m.notifPrefBlueskyQuote(),
		blueskyLike: () => m.notifPrefBlueskyLike(),
		blueskyRepost: () => m.notifPrefBlueskyRepost(),
		blueskyFollow: () => m.notifPrefBlueskyFollow(),
	};
	/** Bluesky の通知の Push（NOTIFY-08）は Bluesky 連携をしている人にだけ出す。 */
	let blueskyLinked = $state(false);

	onMount(() => {
		needsStandalone = needsStandaloneForPush();
	});

	// OAuthの復元より先に開かれることがあるので、セッション（DID）が決まってから、DIDごとに1回読む。
	$effect(() => {
		const did = $session?.did ?? null;
		if (!did || did === preferencesRequestedFor) return;
		preferencesRequestedFor = did;
		untrack(() => {
			notificationPreferences = {};
			preferencesLoadedFor = null;
			preferencesSaving = false;
			preferencesSaveFailed = false;
			blueskyLinked = false;
			void loadNotificationPreferences(did);
			void hasBlueskyViewScope().then((linked) => {
				if (currentDid() === did) blueskyLinked = linked;
			});
		});
	});

	const currentDid = () => $session?.did ?? null;

	async function loadNotificationPreferences(did: string) {
		const seq = ++preferencesLoadSeq;
		const isCurrent = () => seq === preferencesLoadSeq && currentDid() === did;
		preferencesLoading = true;
		preferencesLoadFailed = false;
		try {
			const view = await getPreferences();
			if (!isCurrent()) return;
			notificationPreferences = view.notificationPreferences ?? {};
			preferencesLoadedFor = did;
		} catch {
			if (isCurrent()) preferencesLoadFailed = true;
		} finally {
			if (isCurrent()) preferencesLoading = false;
		}
	}

	function toggleCategory(
		category: Exclude<NotificationPreferenceCategory, BlueskyPushCategory>,
		enabled: boolean,
	) {
		return savePreferences(withNotificationCategory(notificationPreferences, category, enabled));
	}

	function toggleBlueskyPush(category: BlueskyPushCategory, enabled: boolean) {
		return savePreferences(withBlueskyPush(notificationPreferences, category, enabled));
	}

	async function savePreferences(next: NotificationPreferences) {
		const did = currentDid();
		// 設定全体を送るので、今のアカウントの設定を読めていなければ送らない。
		if (preferencesSaving || !did || preferencesLoadedFor !== did) return;
		const previous = notificationPreferences;
		// 先に見た目を変え、失敗したら戻す。保存中は他のトグルを止めて送信を直列にする。
		notificationPreferences = next;
		preferencesSaving = true;
		preferencesSaveFailed = false;
		try {
			const view = await putPreferences({
				notificationPreferences: next,
				notificationPreferencesUpdatedAt: new Date().toISOString(),
			});
			if (currentDid() !== did) return;
			notificationPreferences = view.notificationPreferences ?? next;
		} catch {
			if (currentDid() !== did) return;
			notificationPreferences = previous;
			preferencesSaveFailed = true;
		} finally {
			if (currentDid() === did) preferencesSaving = false;
		}
	}

	// 購読状態の同期は +layout.svelte がセッション確立時に済ませている（ページを開かないと
	// 直らない状態を作らないため）。開いたときにも鍵の照合のため読み直す（NOTIFY-17）。
	// 直前の同期と重なる分は refreshPushState の間引きで省かれる。
	$effect(() => {
		if ($session?.did) untrack(() => void refreshPushState());
	});

	async function toggle(next: boolean) {
		if (next) await enablePush();
		else await disablePush();
	}

	function retryPush() {
		// 張り替えの失敗は購読を作り直す操作で直す。外したあとに失敗していると読み直しでは戻らない。
		if (pushState.error === 'key-repair-failed') void enablePush();
		else void refreshPushState({ force: true });
	}

	function errorMessage(error: PushError): string {
		switch (error) {
			case 'auth-required':
				return m.pushAuthRequired();
			case 'push-unavailable':
				return m.pushUnavailable();
			case 'network':
				return m.pushNetworkError();
			case 'unsubscribe-failed':
				return m.pushUnsubscribeFailed();
			case 'permission-denied':
				return m.pushBlocked();
			case 'key-repair-failed':
				return m.pushKeyRepairFailed();
			default:
				return m.pushRegistrationFailed();
		}
	}

	async function reauthorize() {
		if (!$session || reauthBusy) return;
		reauthBusy = true;
		setOAuthReturnTo('/settings/notifications');
		try {
			// 権限の取り直しでオプトイン済みの機能を落とさないよう、現状を含めて要求する。
			await signIn($session.did, { ...(await grantedOptIns()), refreshPermissions: true });
		} catch (cause) {
			notifyReauthFailure(cause);
		} finally {
			reauthBusy = false;
		}
	}
</script>

<SettingsPage title={m.settingsNotificationsTitle()}>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.pushSignInRequired()} />
	{:else if !$session}
		<Spinner />
	{:else}
		<SettingsSection title={m.pushLegend()} description={m.pushHelp()}>
			{#if needsStandalone}
				<SettingRow description={m.pushIosInstallNote()} />
			{:else if !pushState.supported}
				<SettingRow description={m.pushUnsupported()} />
			{:else if pushState.permission === 'denied'}
				<SettingRow description={pushState.intentOn ? m.pushIntentBlocked() : m.pushBlocked()} />
			{:else}
				{#if pushState.intentOn && !pushState.browserSubscribed && pushState.permission === 'default'}
					<SettingRow description={m.pushIntentPermissionReset()} />
				{/if}
				<SettingRow label={m.pushEnableLabel()} description={m.pushDeviceNote()}>
					{#snippet control({ labelId, descriptionId })}
						<ToggleSwitch
							checked={pushState.browserSubscribed}
							labelledby={labelId}
							describedby={descriptionId}
							disabled={pushState.busy || reauthBusy}
							onchange={toggle}
						/>
					{/snippet}
				</SettingRow>
				{#if pushState.error}
					<SettingRow>
						<div class="push-error" role="alert">
							<p>{errorMessage(pushState.error)}</p>
							{#if pushState.error === 'auth-required'}
								<Button
									variant="primary"
									size="sm"
									type="button"
									disabled={reauthBusy}
									onclick={reauthorize}
								>
									{reauthBusy ? m.pushReauthPending() : m.pushRefreshPermissions()}
								</Button>
							{:else if pushState.error !== 'permission-denied'}
								<Button
									variant="secondary"
									size="sm"
									type="button"
									disabled={pushState.busy}
									onclick={retryPush}>{m.pushRetry()}</Button
								>
							{/if}
						</div>
					</SettingRow>
				{/if}
			{/if}
		</SettingsSection>

		<!-- 種別の行は群ごとの小分け（level 3）に並べ、この section は見出しと説明だけを持つ。 -->
		<SettingsSection title={m.notifPrefTitle()} description={m.notifPrefHelp()} plain>
			{#if preferencesLoading}
				<Spinner />
			{:else if preferencesLoadFailed}
				<div class="push-error" role="alert">
					<p>{m.notifPrefLoadFailed()}</p>
					<Button
						variant="secondary"
						size="sm"
						type="button"
						onclick={() => {
							const did = currentDid();
							if (did) void loadNotificationPreferences(did);
						}}>{m.pushRetry()}</Button
					>
				</div>
			{:else}
				{#each NOTIFICATION_PREFERENCE_GROUPS as group (group.id)}
					<SettingsSection title={groupTitle[group.id]()} level={3}>
						{#each group.categories as category (category)}
							<SettingRow
								label={categoryLabel[category]()}
								description={categoryNote[category]?.()}
							>
								{#snippet control({ labelId, descriptionId })}
									<ToggleSwitch
										checked={isNotificationCategoryEnabled(notificationPreferences, category)}
										labelledby={labelId}
										describedby={descriptionId}
										disabled={preferencesSaving}
										onchange={(enabled) => void toggleCategory(category, enabled)}
									/>
								{/snippet}
							</SettingRow>
						{/each}
					</SettingsSection>
				{/each}
				{#if preferencesSaveFailed}
					<p class="settings-error" role="alert">{m.notifPrefSaveFailed()}</p>
				{/if}
			{/if}
		</SettingsSection>

		{#if blueskyLinked && !preferencesLoading && !preferencesLoadFailed}
			<SettingsSection title={m.notifPrefBlueskyTitle()} description={m.notifPrefBlueskyHelp()}>
				{#each BLUESKY_PUSH_CATEGORIES as category (category)}
					<SettingRow label={blueskyLabel[category]()}>
						{#snippet control({ labelId })}
							<ToggleSwitch
								checked={isBlueskyPushEnabled(notificationPreferences, category)}
								labelledby={labelId}
								disabled={preferencesSaving}
								onchange={(enabled) => void toggleBlueskyPush(category, enabled)}
							/>
						{/snippet}
					</SettingRow>
				{/each}
			</SettingsSection>
		{/if}
	{/if}
</SettingsPage>

<style>
	.push-error {
		display: grid;
		justify-items: start;
		gap: 8px;
	}
	.push-error p {
		margin: 0;
		color: var(--danger);
		font-size: 0.875rem;
	}
</style>
