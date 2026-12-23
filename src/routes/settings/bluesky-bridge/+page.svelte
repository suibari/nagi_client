<script lang="ts">
	import { page } from '$app/state';
	import Avatar from '$lib/components/Avatar.svelte';
	import Button from '$lib/components/Button.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import {
		cancelBlueskyMoodImport,
		deleteBlueskyMoodImport,
		getBlueskyMoodImport,
		startBlueskyMoodImport,
	} from '$lib/api/appview';
	import { isRateLimited } from '$lib/api/rate-limit';
	import type { ActorView, BlueskyMoodImportView } from '$lib/api/types';
	import { classifyBridgeError, reauthorizeBridge } from '$lib/bluesky-bridge/actions';
	import {
		moodImportErrorMessage,
		moodImportRetryText,
		moodImportStatusText,
	} from '$lib/bluesky-bridge/messages';
	import {
		canStartImport,
		importRetryAfter,
		isImportActive,
	} from '$lib/bluesky-bridge/mood-import';
	import {
		findNagiCandidates,
		importMembers,
		initialSelection,
		readFollowDids,
		toggleSelection,
	} from '$lib/bluesky-bridge/follows';
	import { m } from '$lib/i18n/i18n.svelte';
	import { featureEnabled } from '$lib/preferences/feature-switches';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import { privateList } from '$lib/private-list/private-list.svelte';

	/** 取得待ち・採点中の状態を読み直す間隔。300件でおよそ15分かかるので詰めない。 */
	const POLL_MS = 15_000;

	// ---- 感情グラフ（DIARY-09〜11, PROFILE-11, API-22） ----
	let seed = $state<BlueskyMoodImportView>();
	let seedLoading = $state(false);
	let seedUnavailable = $state(false);
	let seedBusy = $state(false);
	let seedError = $state('');
	let needsAuthorization = $state(false);
	/** 確認中の操作。取得待ち・採点中は止める（cancel）、完了は取り消す（delete）。 */
	let confirming = $state<'cancel' | 'delete'>();
	let seedOwner: string | undefined;
	/** 再開できる時刻を過ぎたら押せるようにするための時計。 */
	let now = $state(new Date());

	async function loadSeed(quiet = false) {
		const did = $session?.did;
		if (!did) return;
		if (!quiet) seedLoading = true;
		try {
			const value = await getBlueskyMoodImport();
			if ($session?.did !== did) return;
			seed = value;
			now = new Date();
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

	// 取得待ち・採点中のあいだだけ、間隔を空けて読み直す。
	$effect(() => {
		if (!isImportActive(seed?.state)) return;
		const timer = setInterval(() => void loadSeed(true), POLL_MS);
		return () => clearInterval(timer);
	});

	// 再開の間隔中は、その時刻に開始を押せるようにする。
	$effect(() => {
		const at = importRetryAfter(seed, now);
		if (!at) return;
		const timer = setTimeout(() => (now = new Date()), at.getTime() - Date.now() + 500);
		return () => clearTimeout(timer);
	});

	async function runSeed(action: () => Promise<BlueskyMoodImportView>) {
		if (seedBusy) return;
		seedBusy = true;
		seedError = '';
		needsAuthorization = false;
		try {
			seed = await action();
			now = new Date();
			confirming = undefined;
		} catch (cause) {
			const kind = classifyBridgeError(cause);
			if (kind === 'auth') needsAuthorization = true;
			else if (kind === 'unavailable') seedUnavailable = true;
			else {
				seedError = moodImportErrorMessage(kind);
				// 間隔中（rate_limited）は、再開できる時刻を状態から読み直して示す。
				if (kind === 'rate_limited') await loadSeed(true);
			}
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

	// 止めているあいだは引き継ぎを始められない（PROFILE-22）。
	const activityAnalysis = featureEnabled('activityAnalysis');

	const seedDescription = $derived(
		seedUnavailable ? m.bridgeUnavailable() : seed ? moodImportStatusText(seed) : undefined,
	);
	const retryText = $derived(seedUnavailable ? undefined : moodImportRetryText(seed, now));
	const startable = $derived(canStartImport(seed, now));
	const startLabel = $derived(
		seed && seed.state !== 'none' ? m.bridgeMoodRetry() : m.bridgeStart(),
	);

	// ---- フォローの取り込み（PROFILE-12） ----
	type FollowState =
		'idle' | 'loading' | 'ready' | 'error' | 'auth' | 'homeListUnavailable' | 'unavailable';
	let followState = $state<FollowState>('idle');
	let candidates = $state<ActorView[]>([]);
	let selected = $state<string[]>([]);
	let importing = $state(false);
	let progress = $state(0);
	let importTotal = $state(0);
	let importedCount = $state(0);
	let importFailed = $state(false);
	/** 混雑（429）で、続きを試すのを待っている。 */
	let waiting = $state(false);
	let followRateLimited = $state(false);
	let reauthorizeFailed = $state(false);
	let followOwner: string | undefined;

	const remaining = $derived(Math.max(0, privateList.limit - privateList.members.length));

	async function loadFollows() {
		const did = $session?.did;
		if (!did || followState === 'loading') return;
		followOwner = did;
		followState = 'loading';
		followRateLimited = false;
		candidates = [];
		selected = [];
		importedCount = 0;
		importFailed = false;
		waiting = false;
		reauthorizeFailed = false;
		const resume = {
			onWaiting: (value: boolean) => {
				if ($session?.did === did) waiting = value;
			},
			active: () => $session?.did === did,
		};
		try {
			// 既存メンバーとミュートを確かめてから候補を絞る。読めなければ取り込ませない。
			await Promise.all([
				privateList.load(resume.onWaiting),
				mutes.loaded ? undefined : mutes.load(),
			]);
			if ($session?.did !== did) return;
			if (!privateList.loaded) {
				followState =
					classifyBridgeError(privateList.loadError) === 'auth' ? 'auth' : 'homeListUnavailable';
				return;
			}
			if (!mutes.loaded) throw new Error('mutes unavailable');
			const follows = await readFollowDids(did, resume);
			const found = await findNagiCandidates(
				follows,
				(value) => value === did || privateList.has(value) || mutes.hasActor(value),
				undefined,
				resume,
			);
			if ($session?.did !== did) return;
			candidates = found;
			selected = initialSelection(found, remaining);
			followState = 'ready';
		} catch (cause) {
			if ($session?.did !== did) return;
			// Nagi利用者の照会（API-24）を AppView がまだ持たないときは準備中と示す。
			const kind = classifyBridgeError(cause);
			followState = kind === 'unavailable' || kind === 'auth' ? kind : 'error';
			followRateLimited = isRateLimited(cause);
		}
	}

	async function reauthorizeFollows() {
		reauthorizeFailed = false;
		try {
			await reauthorizeBridge(`${page.url.pathname}?follows=1`);
		} catch {
			reauthorizeFailed = true;
		}
	}

	// 案内から来たとき（?follows=1）はすぐ読み込む。
	$effect(() => {
		const did = $session?.did;
		if (!$oauthReady || !did || followOwner === did) return;
		if (page.url.searchParams.get('follows') === '1') void loadFollows();
		else {
			followOwner = did;
			// 前のアカウントの候補を残さない。
			followState = 'idle';
			candidates = [];
			selected = [];
		}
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
		const active = () => $session?.did === owner;
		const result = await importMembers(
			targets,
			(actor) => {
				// 書き込み先は呼んだ時点のアカウントで決まるので、切り替わっていたら止める。
				if (!active()) return Promise.reject(new Error('OAuth session changed'));
				return privateList.toggle(actor, true);
			},
			(done) => (progress = done),
			{ active, onWaiting: (value) => (waiting = value) },
		);
		importing = false;
		waiting = false;
		if ($session?.did !== owner) return;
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
					<p class="status-text" data-seed-status={seedUnavailable ? 'unavailable' : seed?.state}>
						{#if isImportActive(seed?.state)}<Spinner inline size="sm" />{/if}
						{seedDescription ?? ''}
					</p>
					{#if retryText}<p class="retry-text">{retryText}</p>{/if}
					{#if needsAuthorization}
						<p class="settings-error" role="alert">{m.bridgeReauthNeeded()}</p>
					{:else if seed && !$activityAnalysis && !isImportActive(seed.state) && seed.state !== 'done'}
						<p class="retry-text">{m.bridgeMoodActivityPaused()}</p>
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
						{:else if seed?.state === 'done'}
							<Button variant="secondary" size="sm" href="/diary">{m.bridgeMoodOpenGraph()}</Button>
							{#if !confirming}
								<Button
									variant="ghost"
									size="sm"
									disabled={seedBusy}
									onclick={() => (confirming = 'delete')}>{m.bridgeMoodCancel()}</Button
								>
							{/if}
						{:else if isImportActive(seed?.state)}
							{#if !confirming}
								<Button
									variant="ghost"
									size="sm"
									disabled={seedBusy}
									onclick={() => (confirming = 'cancel')}>{m.bridgeMoodStop()}</Button
								>
							{/if}
						{:else if seed && !$activityAnalysis}
							<Button variant="primary" size="sm" disabled>{startLabel}</Button>
							<Button variant="ghost" size="sm" href="/settings/activity-analysis"
								>{m.activityAnalysisOpenSettings()}</Button
							>
						{:else if seed}
							<Button
								variant={seed.state === 'none' ? 'primary' : 'secondary'}
								size="sm"
								disabled={seedBusy || !startable}
								onclick={() => runSeed(startBlueskyMoodImport)}>{startLabel}</Button
							>
						{/if}
					</div>
					{#if confirming}
						{@const label = confirming === 'cancel' ? m.bridgeMoodStop() : m.bridgeMoodCancel()}
						<div class="confirm" role="group" aria-label={label}>
							<p>
								{confirming === 'cancel' ? m.bridgeMoodStopConfirm() : m.bridgeMoodCancelConfirm()}
							</p>
							<div class="actions">
								<Button
									variant="secondary"
									size="sm"
									disabled={seedBusy}
									onclick={() => (confirming = undefined)}>{m.bridgeMoodCancelKeep()}</Button
								>
								<Button
									variant="danger"
									size="sm"
									disabled={seedBusy}
									onclick={() =>
										runSeed(
											confirming === 'cancel' ? cancelBlueskyMoodImport : deleteBlueskyMoodImport,
										)}>{label}</Button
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
						<p class="settings-error" role="alert">
							{followRateLimited ? m.bridgeFollowsRateLimited() : m.bridgeFollowsLoadFailed()}
						</p>
					{/if}
					<div class="actions">
						<Button variant="primary" size="sm" onclick={loadFollows}
							>{m.bridgeFollowsLoad()}</Button
						>
					</div>
				</div>
			{:else if followState === 'unavailable'}
				<SettingRow description={m.bridgeFollowsUnavailable()} />
			{:else if followState === 'auth'}
				<div class="setting-row bridge-status">
					<p class="settings-error" role="alert">
						{reauthorizeFailed ? m.bridgeMoodActionFailed() : m.bridgeReauthNeeded()}
					</p>
					<div class="actions">
						<Button variant="primary" size="sm" onclick={reauthorizeFollows}
							>{m.bridgeReauthorize()}</Button
						>
					</div>
				</div>
			{:else if followState === 'loading'}
				<SettingRow description={waiting ? m.bridgeFollowsWaiting() : m.bridgeFollowsLoading()}
					><Spinner /></SettingRow
				>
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
							{importing && waiting
								? m.bridgeFollowsImportWaiting({ done: progress, total: importTotal })
								: importing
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
		grid-template-columns: minmax(0, 1fr);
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
	.retry-text {
		margin: 0;
		font-size: 0.8rem;
		color: var(--text-muted);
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
