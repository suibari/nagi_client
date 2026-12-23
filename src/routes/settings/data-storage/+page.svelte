<script lang="ts">
	import { notifyReauthFailure } from '$lib/oauth/reauthorize-failure';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import Button from '$lib/components/Button.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import {
		consumePrivateSpaceMigrationCallback,
		oauthReady,
		session,
		setOAuthReturnTo,
		signIn,
		type OAuthSession,
	} from '$lib/oauth/session.svelte';
	import { grantedOptIns, hasPrivateSpaceScope } from '$lib/optin/scope-optin';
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
	let startedFor: OAuthSession | null = null;

	const stepLabel = (value: MigrationStep) =>
		({
			preparing: m.privateSpaceStepPreparing(),
			writing: m.privateSpaceStepWriting(),
			verifying: m.privateSpaceStepVerifying(),
			retrying: m.privateSpaceStepRetrying(),
		})[value];

	const benefits = [
		{ icon: 'shield', text: m.privateSpaceBenefitOwn },
		{ icon: 'apps', text: m.privateSpaceBenefitApps },
		{ icon: 'image', text: m.privateSpaceBenefitDraftImages },
		{ icon: 'hide', text: m.privateSpaceBenefitReactions },
		{ icon: 'refresh', text: m.privateSpaceBenefitRevert },
	];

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

	async function recheck(current = $session) {
		support = 'checking';
		const result = await checkPdsSupport();
		if ($session === current) support = result;
	}

	$effect(() => {
		const current = $session;
		if (startedFor === current) return;
		startedFor = current;
		step = null;
		reverting = false;
		confirmingRevert = false;
		message = '';
		support = 'checking';
		if (!current) return;
		void (async () => {
			await refreshPrivateStorage();
			if ($session !== current) return;
			await recheck(current);
			if ($session !== current) return;
			if (page.url.searchParams.has(CONTINUE_PARAM)) {
				const url = new URL(page.url);
				url.searchParams.delete(CONTINUE_PARAM);
				replaceState(url, {});
			}
			if (
				consumePrivateSpaceMigrationCallback(current) &&
				canMigrate &&
				(await hasPrivateSpaceScope({ manage: true })) &&
				$session === current
			)
				await migrate(current);
		})();
	});

	async function startMigration() {
		const current = $session;
		if (!current || !canMigrate) return;
		message = '';
		const hasScope = await hasPrivateSpaceScope({ manage: true });
		if ($session !== current) return;
		if (!hasScope) {
			const options = await grantedOptIns();
			if ($session !== current) return;
			setOAuthReturnTo('/settings/data-storage');
			await signIn(current.did, {
				...options,
				privateSpace: true,
				privateSpaceMigration: true,
				refreshPermissions: true,
			}).catch(notifyReauthFailure);
			return;
		}
		await migrate(current);
	}

	async function migrate(current: OAuthSession) {
		step = 'preparing';
		try {
			const result = await migratePrivateData((next) => {
				if ($session === current) step = next;
			});
			if ($session === current)
				message =
					result === 'migrated' ? m.privateSpaceMigrated() : m.privateSpaceMigrationFailed();
		} catch {
			if ($session === current) message = m.privateSpaceMigrationFailed();
		} finally {
			if ($session === current) step = null;
		}
	}

	async function revert() {
		const current = $session;
		if (!current || busy) return;
		reverting = true;
		message = '';
		try {
			await revertToNagi();
			if ($session !== current) return;
			confirmingRevert = false;
			message = m.privateSpaceReverted();
		} catch {
			if ($session === current) message = m.privateSpaceRevertFailed();
		} finally {
			if ($session === current) reverting = false;
		}
	}
</script>

<SettingsPage title={m.settingsDataStorageTitle()} description={m.privateSpaceIntro()}>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.privateSpaceSignInRequired()} />
	{:else if $session && !privateStorage.loaded}
		<Spinner size="sm" />
	{:else if $session}
		<SettingsSection title={m.privateSpaceCurrent()}>
			<div class="route" class:migrating={privateStorage.mode === 'migrating'}>
				<p class="visually-hidden">{storageLabel()}</p>
				<div class="place" aria-hidden="true" class:current={privateStorage.mode === 'appview'}>
					<span class="place-icon"><Icon name="nagi" size={20} /></span>
					<span class="place-name">{m.privateSpaceStorageAppview()}</span>
				</div>
				<div class="route-line" aria-hidden="true">
					{#if privateStorage.mode === 'migrating'}
						<span class="route-status">{m.privateSpaceStorageMigrating()}</span>
					{/if}
				</div>
				<div class="place" aria-hidden="true" class:current={privateStorage.mode === 'space'}>
					<span class="place-icon"><Icon name="user" size={20} /></span>
					<span class="place-name">{m.privateSpaceStorageSpace()}</span>
				</div>
			</div>
		</SettingsSection>

		<SettingsSection title={m.privateSpaceBenefitsTitle()}>
			<ul class="benefits">
				{#each benefits as benefit (benefit.icon)}
					<li>
						<span class="benefit-icon"><Icon name={benefit.icon} size={18} /></span>
						<span>{benefit.text()}</span>
					</li>
				{/each}
			</ul>
		</SettingsSection>

		<div class="scope">
			<section class="scope-card">
				<h2><Icon name="user" size={18} />{m.privateSpaceMovesTitle()}</h2>
				<p>{m.privateSpaceMovesList()}</p>
				<p class="scope-note">{m.privateSpaceReactionsNote()}</p>
				{#if privateStorage.mode === 'space' && privateStorage.settingsStorage === 'appview'}
					<p class="scope-note">{m.privateSpaceSettingsPending()}</p>
				{/if}
				{#if privateStorage.settingsStorage === 'space' && privateStorage.bundledPausePeriods > 0}
					<p class="scope-note">
						{m.privateSpacePausesBundled({ count: privateStorage.bundledPausePeriods })}
					</p>
				{/if}
			</section>
			<section class="scope-card">
				<h2><Icon name="nagi" size={18} />{m.privateSpaceStaysTitle()}</h2>
				<p>{m.privateSpaceStaysList()}</p>
			</section>
		</div>

		<p class="visibility-note">
			<Icon name="info" size={18} />
			<span>{m.privateSpaceVisibilityNote()}</span>
		</p>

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
						<Button variant="secondary" size="sm" type="button" onclick={() => recheck()}>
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
	.route {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(32px, 96px) minmax(0, 1fr);
		align-items: center;
		padding: 20px 16px;
	}
	.place {
		display: grid;
		justify-items: center;
		gap: 8px;
		padding: 16px 8px;
		color: var(--text-muted);
		border: 1px solid var(--line);
		border-radius: 10px;
		transition:
			color 0.2s ease,
			border-color 0.2s ease,
			background-color 0.2s ease;
	}
	.place-icon {
		display: grid;
		place-items: center;
		inline-size: 40px;
		block-size: 40px;
		background: var(--surface-2);
		border-radius: 50%;
	}
	.place-name {
		font-size: 0.9rem;
		font-weight: 500;
	}
	.place.current {
		color: var(--text-strong);
		background: var(--accent-weak);
		border-color: var(--accent-border);
	}
	.place.current .place-icon {
		color: var(--text-on-accent);
		background: var(--accent);
	}
	/* 今の保存先の印。経路図以外では使わない。 */
	.place.current .place-name::before {
		content: '';
		display: inline-block;
		inline-size: 8px;
		block-size: 8px;
		margin-inline-end: 8px;
		vertical-align: 0.1em;
		background: var(--accent-strong);
		border-radius: 50%;
	}
	.route-line {
		position: relative;
		display: grid;
		place-items: center;
		block-size: 24px;
		margin-inline: 8px;
	}
	.route-line::before {
		content: '';
		position: absolute;
		inset-inline: 0;
		inset-block-start: 50%;
		border-top: 1px dashed var(--line-strong);
	}
	.migrating .route-line::before {
		border-top-color: var(--accent-strong);
	}
	.route-status {
		position: relative;
		padding: 0 8px;
		color: var(--accent-strong);
		font-size: 0.75rem;
		background: var(--surface-1);
	}

	.benefits {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
		background: var(--surface-1);
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	.benefits li {
		display: grid;
		grid-template-columns: 32px minmax(0, 1fr);
		align-items: start;
		gap: 12px;
		padding: 12px 16px;
		color: var(--text-strong);
		font-size: 0.9rem;
		line-height: 1.6;
	}
	/* 1行のときに32pxのアイコン枠と中心を揃える。 */
	.benefits li > span:last-child {
		padding-block-start: 4px;
	}
	.benefits li + li {
		border-top: 1px solid var(--line);
	}
	.benefit-icon {
		display: grid;
		place-items: center;
		inline-size: 32px;
		block-size: 32px;
		color: var(--text-muted);
		background: var(--surface-2);
		border-radius: 8px;
	}

	.scope {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 12px;
	}
	.scope-card {
		display: grid;
		align-content: start;
		gap: 8px;
		padding: 16px;
		background: var(--surface-1);
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	.scope-card h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		color: var(--text);
		font-size: 0.875rem;
		font-weight: 600;
	}
	.scope-card h2 :global(.icon) {
		color: var(--text-muted);
	}
	.scope-card p {
		margin: 0;
		color: var(--text-strong);
		font-size: 0.9rem;
		line-height: 1.7;
	}
	.scope-card .scope-note {
		color: var(--text-muted);
		font-size: 0.8rem;
	}

	.visibility-note {
		display: grid;
		grid-template-columns: 18px minmax(0, 1fr);
		gap: 12px;
		margin: 0;
		padding: 12px 16px;
		color: var(--text);
		font-size: 0.85rem;
		line-height: 1.6;
		background: var(--surface-2);
		border-radius: 12px;
	}
	.visibility-note :global(.icon) {
		margin-block-start: 2px;
		color: var(--text-muted);
	}

	.note,
	.message {
		color: var(--text-muted);
		font-size: 0.85rem;
		line-height: 1.6;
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
		gap: 8px;
	}
	.progress {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	@media (prefers-reduced-motion: reduce) {
		.place {
			transition: none;
		}
	}
</style>
