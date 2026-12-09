<script lang="ts">
	import { page } from '$app/state';
	import Avatar from '$lib/components/Avatar.svelte';
	import Button from '$lib/components/Button.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { deleteBlueskySeed, getBlueskySeed, startBlueskySeed } from '$lib/api/appview';
	import type { ActorView, BlueskySeedView } from '$lib/api/types';
	import { classifyBridgeError, reauthorizeBridge } from '$lib/bluesky-bridge/actions';
	import {
		findNagiCandidates,
		importMembers,
		initialSelection,
		readFollowDids,
		toggleSelection,
	} from '$lib/bluesky-bridge/follows';
	import { dateLocale, m } from '$lib/i18n/i18n.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import { privateList } from '$lib/private-list/private-list.svelte';

	/** 作成中の状態を読み直す間隔。採点は数分かかるので詰めない。 */
	const POLL_MS = 15_000;

	// ---- 感情グラフ（DIARY-09, PROFILE-09） ----
	let seed = $state<BlueskySeedView>();
	let seedLoading = $state(false);
	let seedUnavailable = $state(false);
	let seedBusy = $state(false);
	let seedError = $state('');
	let needsAuthorization = $state(false);
	let confirmingCancel = $state(false);
	let seedOwner: string | undefined;

	async function loadSeed(quiet = false) {
		const did = $session?.did;
		if (!did) return;
		if (!quiet) seedLoading = true;
		try {
			const value = await getBlueskySeed();
			if ($session?.did !== did) return;
			seed = value;
			seedUnavailable = false;
			needsAuthorization = false;
		} catch (cause) {
			if ($session?.did !== did) return;
			const kind = classifyBridgeError(cause);
			if (kind === 'unavailable') seedUnavailable = true;
			else if (kind === 'auth') needsAuthorization = true;
			else if (!quiet) seedError = m.loadFailed();
		} finally {
			seedLoading = false;
		}
	}

	$effect(() => {
		const did = $session?.did;
		if (!$oauthReady || !did || seedOwner === did) return;
		seedOwner = did;
		seed = undefined;
		seedError = '';
		void loadSeed();
	});

	// 作成中のあいだだけ、間隔を空けて読み直す。
	$effect(() => {
		if (seed?.status !== 'pending') return;
		const timer = setInterval(() => void loadSeed(true), POLL_MS);
		return () => clearInterval(timer);
	});

	async function runSeed(action: () => Promise<BlueskySeedView>) {
		if (seedBusy) return;
		seedBusy = true;
		seedError = '';
		needsAuthorization = false;
		try {
			seed = await action();
			confirmingCancel = false;
		} catch (cause) {
			const kind = classifyBridgeError(cause);
			if (kind === 'auth') needsAuthorization = true;
			else if (kind === 'unavailable') seedUnavailable = true;
			else seedError = m.bridgeMoodActionFailed();
		} finally {
			seedBusy = false;
		}
	}

	async function reauthorize() {
		seedBusy = true;
		try {
			await reauthorizeBridge(`${page.url.pathname}${page.url.search}`);
		} catch {
			seedError = m.bridgeMoodActionFailed();
		} finally {
			seedBusy = false;
		}
	}

	const longDate = (date: string) =>
		new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), {
			year: 'numeric',
			month: 'long',
			day: 'numeric',
		});
	const seedDescription = $derived.by(() => {
		if (seedUnavailable) return m.bridgeUnavailable();
		switch (seed?.status) {
			case 'pending':
				return m.bridgeMoodPending();
			case 'ready':
				return seed.from && seed.to
					? m.bridgeMoodReady({ from: longDate(seed.from), to: longDate(seed.to) })
					: m.bridgeMoodReadyNoRange();
			case 'insufficient':
				return m.bridgeMoodInsufficient();
			case 'failed':
				return m.bridgeMoodFailed();
			case 'none':
				return m.bridgeMoodNone();
			default:
				return undefined;
		}
	});

	// ---- フォローの取り込み（PROFILE-10） ----
	type FollowState = 'idle' | 'loading' | 'ready' | 'error' | 'homeListUnavailable';
	let followState = $state<FollowState>('idle');
	let candidates = $state<ActorView[]>([]);
	let selected = $state<string[]>([]);
	let importing = $state(false);
	let progress = $state(0);
	let importTotal = $state(0);
	let importedCount = $state(0);
	let importFailed = $state(false);
	let followOwner: string | undefined;

	const remaining = $derived(Math.max(0, privateList.limit - privateList.members.length));

	async function loadFollows() {
		const did = $session?.did;
		if (!did || followState === 'loading') return;
		followOwner = did;
		followState = 'loading';
		candidates = [];
		selected = [];
		importedCount = 0;
		importFailed = false;
		try {
			// 既存メンバーとミュートを確かめてから候補を絞る。読めなければ取り込ませない。
			await Promise.all([privateList.load(), mutes.loaded ? undefined : mutes.load()]);
			if ($session?.did !== did) return;
			if (!privateList.loaded) {
				followState = 'homeListUnavailable';
				return;
			}
			if (!mutes.loaded) throw new Error('mutes unavailable');
			const follows = await readFollowDids(did);
			const found = await findNagiCandidates(
				follows,
				(value) => value === did || privateList.has(value) || mutes.hasActor(value),
			);
			if ($session?.did !== did) return;
			candidates = found;
			selected = initialSelection(found, remaining);
			followState = 'ready';
		} catch {
			if ($session?.did === did) followState = 'error';
		}
	}

	// 案内から来たとき（?follows=1）はすぐ読み込む。
	$effect(() => {
		const did = $session?.did;
		if (!$oauthReady || !did || followOwner === did) return;
		if (page.url.searchParams.get('follows') === '1') void loadFollows();
		else followOwner = did;
	});

	function toggle(did: string) {
		if (importing) return;
		selected = toggleSelection(selected, did, remaining);
	}

	async function importSelected() {
		if (importing || !selected.length) return;
		const owner = $session?.did;
		const targets = candidates.filter(
			(actor) => selected.includes(actor.did) && !privateList.has(actor.did),
		);
		importing = true;
		importFailed = false;
		progress = 0;
		importTotal = targets.length;
		const result = await importMembers(
			targets,
			(actor) => privateList.toggle(actor, true),
			(done) => (progress = done),
		);
		if ($session?.did !== owner) return;
		importing = false;
		importedCount += result.added.length;
		const added = new Set(result.added);
		candidates = candidates.filter((actor) => !added.has(actor.did));
		selected = selected.filter((did) => !added.has(did));
		importFailed = Boolean(result.failedAt);
	}
</script>

<SettingsPage title={m.settingsBridgeTitle()} description={m.settingsBridgeDescription()}>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.homeListSignInRequired()} />
	{:else if $session}
		<SettingsSection title={m.bridgeMoodSection()} description={m.bridgeMoodBody()}>
			<SettingRow description={m.bridgeMoodPrivacy()} />
			<div class="setting-row bridge-status" aria-live="polite">
				{#if seedLoading && !seed}
					<Spinner />
				{:else}
					<p class="status-text" data-seed-status={seedUnavailable ? 'unavailable' : seed?.status}>
						{#if seed?.status === 'pending'}<Spinner inline size="sm" />{/if}
						{seedDescription ?? ''}
					</p>
					{#if needsAuthorization}
						<p class="settings-error" role="alert">{m.bridgeReauthNeeded()}</p>
					{:else if seedError}
						<p class="settings-error" role="alert">{seedError}</p>
					{/if}
					<div class="actions">
						{#if needsAuthorization}
							<Button variant="primary" size="sm" disabled={seedBusy} onclick={reauthorize}
								>{m.bridgeReauthorize()}</Button
							>
						{:else if seedUnavailable}
							<Button variant="primary" size="sm" disabled>{m.bridgeStart()}</Button>
						{:else if seed?.status === 'none'}
							<Button
								variant="primary"
								size="sm"
								disabled={seedBusy}
								onclick={() => runSeed(startBlueskySeed)}>{m.bridgeStart()}</Button
							>
						{:else if seed?.status === 'insufficient' || seed?.status === 'failed'}
							<Button
								variant="secondary"
								size="sm"
								disabled={seedBusy}
								onclick={() => runSeed(startBlueskySeed)}>{m.bridgeMoodRetry()}</Button
							>
						{:else if seed?.status === 'ready'}
							<Button variant="secondary" size="sm" href="/diary">{m.bridgeMoodOpenGraph()}</Button>
						{/if}
						{#if (seed?.status === 'ready' || seed?.status === 'pending') && !confirmingCancel && !needsAuthorization}
							<Button
								variant="ghost"
								size="sm"
								disabled={seedBusy}
								onclick={() => (confirmingCancel = true)}>{m.bridgeMoodCancel()}</Button
							>
						{/if}
					</div>
					{#if confirmingCancel}
						<div class="confirm" role="group" aria-label={m.bridgeMoodCancel()}>
							<p>{m.bridgeMoodCancelConfirm()}</p>
							<div class="actions">
								<Button
									variant="secondary"
									size="sm"
									disabled={seedBusy}
									onclick={() => (confirmingCancel = false)}>{m.bridgeMoodCancelKeep()}</Button
								>
								<Button
									variant="danger"
									size="sm"
									disabled={seedBusy}
									onclick={() => runSeed(deleteBlueskySeed)}>{m.bridgeMoodCancel()}</Button
								>
							</div>
						</div>
					{/if}
				{/if}
			</div>
		</SettingsSection>

		<SettingsSection title={m.bridgeFollowsSection()} description={m.bridgeFollowsSettingsBody()}>
			{#if followState === 'idle' || followState === 'error'}
				<div class="setting-row bridge-status">
					{#if followState === 'error'}
						<p class="settings-error" role="alert">{m.bridgeFollowsLoadFailed()}</p>
					{/if}
					<div class="actions">
						<Button variant="primary" size="sm" onclick={loadFollows}
							>{m.bridgeFollowsLoad()}</Button
						>
					</div>
				</div>
			{:else if followState === 'loading'}
				<SettingRow description={m.bridgeFollowsLoading()}><Spinner /></SettingRow>
			{:else if followState === 'homeListUnavailable'}
				<SettingRow>
					<p class="settings-error" role="alert">{m.bridgeFollowsHomeListUnavailable()}</p>
				</SettingRow>
			{:else}
				{#if importedCount > 0 && !importing}
					<SettingRow>
						<p class="status-text" role="status">
							{importFailed
								? m.bridgeFollowsImportFailed({ count: importedCount })
								: m.bridgeFollowsImported({ count: importedCount })}
						</p>
					</SettingRow>
				{:else if importFailed && !importing}
					<SettingRow>
						<p class="settings-error" role="alert">{m.homeListUpdateFailed()}</p>
					</SettingRow>
				{/if}
				{#if !candidates.length}
					{#if importedCount === 0}<SettingRow description={m.bridgeFollowsEmpty()} />{/if}
				{:else if remaining === 0}
					<SettingRow description={m.bridgeFollowsFull()} />
				{:else}
					<div class="setting-row bridge-toolbar">
						<p class="status-text">
							{importing
								? m.bridgeFollowsImporting({ done: progress, total: importTotal })
								: m.bridgeFollowsSelected({ count: selected.length, remaining })}
						</p>
						<Button
							variant="primary"
							size="sm"
							disabled={importing || !selected.length}
							onclick={importSelected}>{m.bridgeFollowsImport()}</Button
						>
					</div>
				{/if}
				{#if candidates.length}
					<ul class="candidates">
						{#each candidates as actor (actor.did)}
							{@const checked = selected.includes(actor.did)}
							{@const blocked = !checked && selected.length >= remaining}
							<li>
								<label class="candidate" class:blocked>
									<input
										type="checkbox"
										{checked}
										disabled={importing || blocked}
										aria-label={m.bridgeFollowsSelectAria({
											name: actor.displayName || actor.handle,
										})}
										onchange={() => toggle(actor.did)}
									/>
									<Avatar {actor} size="small" />
									<span class="who">
										<strong>{actor.displayName || actor.handle}</strong>
										<span class="muted">@{actor.handle}</span>
									</span>
								</label>
							</li>
						{/each}
					</ul>
				{/if}
				<SettingRow description={m.bridgeFollowsNote()} />
			{/if}
		</SettingsSection>
	{/if}
</SettingsPage>

<style>
	.bridge-status {
		display: grid;
		gap: 10px;
	}
	.status-text {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		font-size: 0.88rem;
		color: var(--text);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.confirm {
		display: grid;
		gap: 8px;
		padding: 12px;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--bg);
	}
	.confirm p {
		margin: 0;
		font-size: 0.85rem;
		color: var(--text-sub);
	}
	.bridge-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
	}
	.candidates {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.candidates li + li {
		border-block-start: 1px solid var(--line);
	}
	.candidate {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 16px;
		cursor: pointer;
	}
	.candidate.blocked {
		cursor: default;
		opacity: 0.55;
	}
	.candidate input {
		flex: 0 0 auto;
		inline-size: 18px;
		block-size: 18px;
		margin: 0;
		accent-color: var(--accent-strong);
	}
	.who {
		display: grid;
		min-inline-size: 0;
	}
	.who strong {
		font-weight: 500;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.who .muted {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.8rem;
	}
</style>
