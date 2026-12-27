<script lang="ts">
	import { errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import ServiceStatusLink from '$lib/components/ServiceStatusLink.svelte';
	import { reauthFailure } from '$lib/oauth/reauthorize-failure';
	import Button from '$lib/components/Button.svelte';
	import { goto } from '$app/navigation';
	import { deleteAccountData, prepareDeleteAccountData } from '$lib/api/appview';
	import { deleteAllNagiRecords } from '$lib/atproto/records';
	import DeleteAccountDataDialog from '$lib/components/DeleteAccountDataDialog.svelte';
	import { clearLocalePreference, m } from '$lib/i18n/i18n.svelte';
	import { clearLanguagePreferences } from '$lib/i18n/languagePreferences.svelte';
	import {
		oauthReady,
		session,
		setOAuthReturnTo,
		signIn,
		signOut,
	} from '$lib/oauth/session.svelte';
	import { grantedOptIns } from '$lib/optin/scope-optin';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import { clearThemePreference } from '$lib/theme';
	import { clearModerationPreferences } from '$lib/moderation/preferences.svelte';
	import { drafts } from '$lib/drafts/drafts.svelte';
	import { clearGuestOmikuji } from '$lib/seasonal/guest-omikuji.svelte';
	import { clearLocalPreferenceCache } from '$lib/preferences/sync.svelte';
	import { clearBookmarkPreferenceCache } from '$lib/bookmarks/bookmarks.svelte';
	import { rememberPrivateSpace } from '$lib/private-space/remembered';
	import {
		deleteAllPrivateSpaceRecords,
		planPrivateSpaceDeletion,
	} from '$lib/private-space/delete-all';

	let confirmation = $state('');
	let dialogOpen = $state(false);
	let busy = $state(false);
	let error = $state<ErrorText>('');
	let needsSpaceReauth = $state(false);
	let reauthorizing = $state(false);
	let matches = $derived(confirmation === m.deleteDataPhrase());

	async function removeEverything() {
		const current = $session;
		if (busy || !current) return;
		busy = true;
		error = '';
		needsSpaceReauth = false;
		const { did } = current;
		try {
			// PROFILE-10: space を消せないなら、どこも消さずに止める。
			const spacePlan = await planPrivateSpaceDeletion(current);
			if ($session !== current) return;
			if (spacePlan === 'reauth') {
				needsSpaceReauth = true;
				return;
			}
			await prepareDeleteAccountData();
			if ($session !== current) return;
			if (spacePlan === 'delete') await deleteAllPrivateSpaceRecords(current);
			if ($session !== current) return;
			await deleteAllNagiRecords();
			if ($session !== current) return;
			await deleteAccountData();
			rememberPrivateSpace(did, false);
			// AppViewの下書きはサーバ削除済み。移行未完了の画像付き旧下書きも端末から消す。
			await drafts.clear(did).catch(() => undefined);
			if ($session !== current) return;
			clearThemePreference();
			clearModerationPreferences(did);
			clearLanguagePreferences();
			clearLocalePreference();
			// 既読位置とお気に入りは AppView と端末の両方にある。サーバー側は
			// deleteAccountData が消すので、端末のキャッシュもここで揃えて消す。
			clearLocalPreferenceCache(did);
			clearBookmarkPreferenceCache(did);
			clearGuestOmikuji();
			// 廃止した「みんなで全肯定」で反応済みの URI（こっそり投稿を含みうる）。
			try {
				localStorage.removeItem('nagi:community-affirmation-reacted:v1');
			} catch {
				/* 端末側の掃除なので失敗しても続ける。 */
			}
			await signOut('data-deletion').catch(() => undefined);
			await goto('/');
		} catch (e) {
			error = e instanceof Error ? e.message : m.deleteDataFailed();
		} finally {
			busy = false;
			dialogOpen = false;
		}
	}

	async function reauthorizeSpace() {
		const current = $session;
		if (!current || reauthorizing) return;
		reauthorizing = true;
		try {
			const options = await grantedOptIns();
			if ($session !== current) return;
			setOAuthReturnTo(location.pathname);
			// 保存先を Nagi に戻した人では grantedOptIns が space を含めないので、明示する。
			await signIn(current.did, { ...options, privateSpace: true, refreshPermissions: true });
		} catch (cause) {
			error = reauthFailure(cause);
		} finally {
			reauthorizing = false;
		}
	}
</script>

<SettingsPage title={m.settingsDeleteTitle()} description={m.deleteDataWarning()}>
	<SettingsSection>
		<SettingRow description={m.draftsClearedNote()} />
		<!-- 「残るもの」の注記。警告と役割が逆（消えない範囲の説明）なので、赤ではなく同じ面の行にする。 -->
		<SettingRow description={m.deleteDataKeptNote()} />
	</SettingsSection>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.deleteDataLoginRequired()} />
	{:else if $session}
		<SettingsSection>
			<SettingRow label={m.deleteDataPhrase()} description={m.deleteDataInstruction()}>
				<input
					class="settings-input"
					bind:value={confirmation}
					autocomplete="off"
					aria-label={m.deleteDataInstruction()}
				/>
			</SettingRow>
		</SettingsSection>
		<div class="settings-actions">
			<Button
				variant="danger"
				disabled={!matches || busy}
				onclick={() => {
					error = '';
					dialogOpen = true;
				}}>{m.deleteDataButton()}</Button
			>
			{#if error}<Button variant="secondary" disabled={busy} onclick={() => (dialogOpen = true)}
					>{m.retry()}</Button
				>{/if}
		</div>
		{#if error}<p class="settings-error" role="alert">{errorTextMessage(error)}</p>
			<ServiceStatusLink failure={error} />{/if}
		{#if needsSpaceReauth}
			<div role="status">
				<SettingsSection>
					<SettingRow description={m.deleteDataSpaceReauthNeeded()}>
						<Button
							variant="secondary"
							size="sm"
							type="button"
							disabled={reauthorizing}
							onclick={() => void reauthorizeSpace()}>{m.privateSpaceReauth()}</Button
						>
					</SettingRow>
				</SettingsSection>
			</div>
		{/if}
	{/if}
</SettingsPage>

{#if dialogOpen}<DeleteAccountDataDialog
		{busy}
		{error}
		onconfirm={() => void removeEverything()}
		oncancel={() => {
			if (!busy) dialogOpen = false;
		}}
	/>{/if}
