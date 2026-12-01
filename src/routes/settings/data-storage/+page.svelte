<script lang="ts">
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import Button from '$lib/components/Button.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { oauthReady, session, setOAuthReturnTo, signIn } from '$lib/oauth/session.svelte';
	import {
		grantedOptIns,
		hasPrivateSpaceScope,
		markOptInPending,
		setOptIn,
	} from '$lib/optin/scope-optin';
	import {
		checkPdsSupport,
		migratePrivateData,
		refreshPrivateStorage,
		revertToNagi,
	} from '$lib/private-space/controller';
	import type { MigrationStep } from '$lib/private-space/migrate';
	import type { PdsSpaceSupport } from '$lib/private-space/pds';
	import { privateStorage } from '$lib/private-space/state.svelte';

	// PREF-04・PREF-05・PREF-06・AUTH-09。
	const CONTINUE_PARAM = 'continue';

	let support = $state<PdsSpaceSupport | 'checking'>('checking');
	let step = $state<MigrationStep | null>(null);
	let reverting = $state(false);
	// 移行の直後に同じ位置へ「Nagiに戻す」が出るので、連打で戻してしまわないよう2段階にする。
	let confirmingRevert = $state(false);
	let message = $state('');
	let startedFor: string | undefined;

	const stepLabel = (value: MigrationStep) =>
		({
			preparing: m.privateSpaceStepPreparing(),
			writing: m.privateSpaceStepWriting(),
			verifying: m.privateSpaceStepVerifying(),
			retrying: m.privateSpaceStepRetrying(),
		})[value];

	const storageLabel = () =>
		privateStorage.mode === 'space'
			? m.privateSpaceStorageSpace()
			: privateStorage.mode === 'migrating'
				? m.privateSpaceStorageMigrating()
				: m.privateSpaceStorageAppview();

	const busy = $derived(step !== null || reverting);
	const canMigrate = $derived(
		privateStorage.enabled && support === 'supported' && privateStorage.mode !== 'space' && !busy,
	);

	async function recheck() {
		support = 'checking';
		support = await checkPdsSupport();
	}

	$effect(() => {
		const did = $session?.did;
		if (!did || startedFor === did) return;
		startedFor = did;
		void (async () => {
			await refreshPrivateStorage();
			await recheck();
			// space の権限の再認可から戻ってきたら、続けて移行する（AUTH-09）。
			const resumed = page.url.searchParams.has(CONTINUE_PARAM);
			if (resumed) {
				const url = new URL(page.url);
				url.searchParams.delete(CONTINUE_PARAM);
				replaceState(url, {});
			}
			// 保留フラグは +layout の resolvePendingOptIns が先に片付けるので、戻り先のクエリと
			// 実際に付与された権限で判断する。
			if (resumed && (await hasPrivateSpaceScope({ manage: true }))) await migrate();
		})();
	});

	async function startMigration() {
		if (!$session || !canMigrate) return;
		message = '';
		if (!(await hasPrivateSpaceScope({ manage: true }))) {
			markOptInPending('privateSpace');
			setOAuthReturnTo(`/settings/data-storage?${CONTINUE_PARAM}=1`);
			await signIn($session.did, {
				...(await grantedOptIns()),
				privateSpace: true,
				refreshPermissions: true,
			});
			return;
		}
		await migrate();
	}

	async function migrate() {
		step = 'preparing';
		try {
			const result = await migratePrivateData((next) => (step = next));
			message = result === 'migrated' ? m.privateSpaceMigrated() : m.privateSpaceMigrationFailed();
			if (result !== 'migrated') setOptIn('privateSpace', false);
		} catch {
			message = m.privateSpaceMigrationFailed();
		} finally {
			step = null;
		}
	}

	async function revert() {
		if (busy) return;
		reverting = true;
		message = '';
		try {
			await revertToNagi();
			confirmingRevert = false;
			message = m.privateSpaceReverted();
		} catch {
			message = m.privateSpaceRevertFailed();
		} finally {
			reverting = false;
		}
	}
</script>

<SettingsPage title={m.settingsDataStorageTitle()} description={m.privateSpaceIntro()}>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.privateSpaceSignInRequired()} />
	{:else if $session && !privateStorage.loaded}
		<Spinner size="sm" />
	{:else if $session}
		<SettingsSection>
			<SettingRow label={m.privateSpaceCurrent()}>
				{#snippet control()}<strong>{storageLabel()}</strong>{/snippet}
			</SettingRow>
		</SettingsSection>

		<section class="scope">
			<h3>{m.privateSpaceBenefitsTitle()}</h3>
			<ul class="benefits">
				<li>{m.privateSpaceBenefitOwn()}</li>
				<li>{m.privateSpaceBenefitApps()}</li>
				<li>{m.privateSpaceBenefitDraftImages()}</li>
				<li>{m.privateSpaceBenefitRevert()}</li>
			</ul>
			<h3>{m.privateSpaceMovesTitle()}</h3>
			<p>{m.privateSpaceMovesList()}</p>
			<h3>{m.privateSpaceStaysTitle()}</h3>
			<p>{m.privateSpaceStaysList()}</p>
			<p class="visibility-note">{m.privateSpaceVisibilityNote()}</p>
		</section>

		<SettingsSection>
			{#if step}
				<p class="progress" role="status">
					<Spinner inline size="sm" decorative />
					{stepLabel(step)}
				</p>
			{:else if privateStorage.mode === 'space' && !confirmingRevert}
				<SettingRow description={m.privateSpaceRevertNote()}>
					{#snippet control()}
						<Button variant="secondary" type="button" onclick={() => (confirmingRevert = true)}>
							{m.privateSpaceRevert()}
						</Button>
					{/snippet}
				</SettingRow>
			{:else if privateStorage.mode === 'space'}
				<p class="note">{m.privateSpaceRevertConfirm()}</p>
				<div class="confirm-actions">
					<Button
						variant="secondary"
						type="button"
						disabled={busy}
						onclick={() => (confirmingRevert = false)}
					>
						{m.privateSpaceRevertCancel()}
					</Button>
					<Button variant="danger" type="button" disabled={busy} onclick={revert}>
						{#if reverting}<Spinner inline size="sm" decorative />{/if}
						{m.privateSpaceRevert()}
					</Button>
				</div>
			{:else}
				{#if privateStorage.mode === 'migrating'}
					<p class="note">{m.privateSpaceMigratingNote()}</p>
				{/if}
				<SettingRow description={m.privateSpacePermissionNote()}>
					{#snippet control()}
						<Button variant="primary" type="button" disabled={!canMigrate} onclick={startMigration}>
							{m.privateSpaceMigrate()}
						</Button>
					{/snippet}
				</SettingRow>
				{#if privateStorage.mode === 'migrating'}
					<SettingRow>
						{#snippet control()}
							<Button variant="secondary" type="button" disabled={busy} onclick={revert}>
								{#if reverting}<Spinner inline size="sm" decorative />{/if}
								{m.privateSpaceRevert()}
							</Button>
						{/snippet}
					</SettingRow>
				{/if}
				{#if !privateStorage.enabled}
					<p class="note">{m.privateSpaceNotReady()}</p>
				{:else if support === 'checking'}
					<p class="note" role="status"><Spinner inline size="sm" decorative /></p>
				{:else if support === 'unsupported'}
					<p class="note">{m.privateSpaceUnsupported()}</p>
				{:else if support === 'unknown'}
					<p class="note">
						{m.privateSpaceCheckFailed()}
						<Button variant="secondary" size="sm" type="button" onclick={recheck}>
							{m.privateSpaceRecheck()}
						</Button>
					</p>
				{/if}
			{/if}
			{#if message}<p class="message" role="status">{message}</p>{/if}
		</SettingsSection>
	{/if}
</SettingsPage>

<style>
	.scope h3 {
		margin: 1rem 0 0.25rem;
		font-size: 0.9rem;
	}
	.benefits {
		margin: 0 0 0.5rem;
		padding-left: 1.25rem;
		line-height: 1.6;
	}
	.scope p {
		margin: 0 0 0.5rem;
		line-height: 1.6;
	}
	.visibility-note,
	.note,
	.message {
		color: var(--text-muted);
		font-size: 0.85rem;
		line-height: 1.6;
	}
	.visibility-note {
		margin: 0.5rem 0;
	}
	/* 面（SettingsSection）の中に直に置く行。SettingRow と同じ内側の余白にして、枠の線に付かないようにする。 */
	.note,
	.message,
	.progress,
	.confirm-actions {
		margin: 0;
		padding: 14px 16px;
	}
	.confirm-actions {
		display: flex;
		gap: 0.5rem;
	}
	.progress {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
</style>
