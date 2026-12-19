<script lang="ts">
	import { onDestroy } from 'svelte';
	import Button from '$lib/components/Button.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { privateStorage } from '$lib/private-space/state.svelte';
	import {
		FINISH_STEPS,
		MoveInFlow,
		type BlockReason,
		type CopyStep,
		type ErrorKind,
		type FinishStep,
		type MoveInState,
	} from '$lib/account-move/flow';

	// AUTH-16。秘密は flow のメモリにだけ置き、この画面の状態には写さない。
	const flow = new MoveInFlow({
		usesPrivateSpace: (did) => privateStorage.isSpace(did),
		onChange: (next) => (s = next),
	});
	let s = $state<MoveInState>(flow.snapshot);

	let handle = $state('');
	let password = $state('');
	let code = $state('');
	let newHandle = $state('');
	let email = $state('');
	let newPassword = $state('');
	let inviteCode = $state('');

	const stage = $derived(s.stage);
	// D5: 台帳へ提出した後は中止を出さない。
	const canCancel = $derived(!s.finished.submit && s.stage.name !== 'done');
	const stepIndex = $derived.by(() => {
		switch (stage.name) {
			case 'start':
			case 'source-code':
			case 'blocked':
				return 0;
			case 'account':
				return 1;
			case 'verify-email':
				return 2;
			case 'copying':
				return 3;
			case 'plc-code':
				return 4;
			default:
				return 5;
		}
	});
	const steps = $derived([
		m.moveInStepLogin(),
		m.moveInStepAccount(),
		m.moveInStepEmail(),
		m.moveInStepCopy(),
		m.moveInStepCode(),
		m.moveInStepFinish(),
	]);

	$effect(() => {
		if (stage.name === 'account' && !newHandle && s.suggestedHandle) newHandle = s.suggestedHandle;
	});

	// 画面を離れるときに、入力した秘密を残さない。
	onDestroy(() => {
		password = '';
		newPassword = '';
		flow.cancel();
	});

	const errorText: Record<ErrorKind, () => string> = {
		'wrong-password': m.moveInErrorWrongPassword,
		'app-password': m.moveInErrorAppPassword,
		'rate-limited': m.moveInErrorRateLimited,
		network: m.moveInErrorNetwork,
		'handle-taken': m.moveInErrorHandleTaken,
		'handle-invalid': m.moveInErrorHandleInvalid,
		'email-taken': m.moveInErrorEmailTaken,
		'email-invalid': m.moveInErrorEmailInvalid,
		invite: m.moveInErrorInvite,
		'password-weak': m.moveInErrorPasswordWeak,
		'code-invalid': m.moveInErrorCodeInvalid,
		'code-expired': m.moveInErrorCodeExpired,
		unknown: m.moveInErrorUnknown,
	};
	const blockedText: Record<BlockReason, () => string> = {
		'not-plc': m.moveInBlockedNotPlc,
		'already-here': m.moveInBlockedAlreadyHere,
		'too-large': m.moveInBlockedTooLarge,
		'handle-not-found': m.moveInBlockedHandleNotFound,
		'private-space': m.moveInBlockedPrivateSpace,
	};
	const copyText: Record<CopyStep, () => string> = {
		repo: m.moveInCopyRepo,
		blobs: m.moveInCopyBlobs,
		preferences: m.moveInCopyPreferences,
		'request-code': m.moveInCopyRequestCode,
	};
	const finishText: Record<FinishStep, () => string> = {
		refresh: m.moveInFinishRefresh,
		submit: m.moveInFinishSubmit,
		activate: m.moveInFinishActivate,
		deactivate: m.moveInFinishDeactivate,
	};
	const COPY_STEPS: CopyStep[] = ['repo', 'blobs', 'preferences', 'request-code'];

	async function start(event: SubmitEvent) {
		event.preventDefault();
		const secret = password;
		password = '';
		await flow.start({ handle, password: secret });
	}

	async function submitCode(event: SubmitEvent, action: (code: string) => Promise<void>) {
		event.preventDefault();
		const value = code;
		await action(value);
		if (!s.error) code = '';
	}

	async function prepare(event: SubmitEvent) {
		event.preventDefault();
		await flow.prepareAccount({ handle: newHandle, email, password: newPassword, inviteCode });
		if (!s.error) newPassword = '';
	}

	function restart() {
		location.reload();
	}

	function stepState(step: string, list: readonly string[], current: string) {
		const index = list.indexOf(step);
		const now = list.indexOf(current);
		return index < now ? 'done' : index === now ? 'now' : 'later';
	}
</script>

<section class="auth-card move-in-card" aria-labelledby="move-in-title">
	<header class="move-in-head">
		<img class="mark" src="/nagi_icon.png" alt="" />
		<h1 id="move-in-title">{m.moveInTitle()}</h1>
	</header>

	<ol class="steps" aria-label={m.moveInStepsLabel()}>
		{#each steps as label, index (label)}
			<li
				class:done={index < stepIndex}
				class:now={index === stepIndex}
				aria-current={index === stepIndex ? 'step' : undefined}
			>
				<span class="dot" aria-hidden="true">{index < stepIndex ? '✓' : index + 1}</span>
				<span class="label">{label}</span>
			</li>
		{/each}
	</ol>

	{#if stage.name === 'start'}
		<p class="lead">{m.moveInLead()}</p>
		<section class="note trust" aria-labelledby="move-in-trust">
			<h2 id="move-in-trust">{m.moveInTrustTitle()}</h2>
			<p>{m.moveInTrustBody()}</p>
		</section>
		<section class="note" aria-labelledby="move-in-before">
			<h2 id="move-in-before">{m.moveInBeforeTitle()}</h2>
			<ul>
				<li>{m.moveInBefore1()}</li>
				<li>{m.moveInBefore2()}</li>
				<li>{m.moveInBefore3()}</li>
				<li>{m.moveInBefore4()}</li>
			</ul>
		</section>
		<form onsubmit={start}>
			<label>
				{m.moveInHandleLabel()}
				<input
					bind:value={handle}
					autocomplete="username"
					autocapitalize="none"
					spellcheck="false"
					placeholder="yourname.bsky.social"
					required
				/>
			</label>
			<label>
				{m.moveInPasswordLabel()}
				<input
					type="password"
					bind:value={password}
					autocomplete="current-password"
					aria-describedby="move-in-password-note"
					required
				/>
				<span class="hint" id="move-in-password-note">{m.moveInPasswordNote()}</span>
			</label>
			{@render error()}
			<Button type="submit" variant="primary" size="lg" block disabled={s.busy || !handle.trim()}>
				{m.moveInStart()}
			</Button>
		</form>
	{:else if stage.name === 'source-code'}
		<h2>{m.moveInSourceCodeTitle()}</h2>
		<p>{m.moveInSourceCodeNote()}</p>
		<form onsubmit={(event) => submitCode(event, (value) => flow.submitSourceCode(value))}>
			{@render codeField()}
			{@render error()}
			<Button type="submit" variant="primary" size="lg" block disabled={s.busy || !code.trim()}>
				{m.moveInContinue()}
			</Button>
		</form>
	{:else if stage.name === 'blocked'}
		<p class="error" role="alert">{blockedText[stage.reason]()}</p>
		<Button variant="secondary" size="lg" block onclick={restart}>{m.moveInBack()}</Button>
	{:else if stage.name === 'account'}
		<h2>{m.moveInAccountTitle()}</h2>
		<p>{m.moveInAccountNote({ handle: s.source?.handle ?? '' })}</p>
		<form onsubmit={prepare}>
			<label>
				{m.moveInNewHandleLabel()}
				<input
					bind:value={newHandle}
					autocapitalize="none"
					spellcheck="false"
					aria-describedby="move-in-handle-note"
					required
				/>
				<span class="hint" id="move-in-handle-note">{m.moveInNewHandleNote()}</span>
			</label>
			<label>
				{m.moveInEmailLabel()}
				<input
					type="email"
					bind:value={email}
					autocomplete="email"
					aria-describedby="move-in-email-note"
					required
				/>
				<span class="hint" id="move-in-email-note">{m.moveInEmailNote()}</span>
			</label>
			<label>
				{m.moveInNewPasswordLabel()}
				<input
					type="password"
					bind:value={newPassword}
					autocomplete="new-password"
					aria-describedby="move-in-new-password-note"
					required
				/>
				<span class="hint" id="move-in-new-password-note">{m.moveInNewPasswordNote()}</span>
			</label>
			{#if s.server?.inviteCodeRequired}
				<label>
					{m.moveInInviteLabel()}
					<input bind:value={inviteCode} autocapitalize="none" spellcheck="false" required />
				</label>
			{/if}
			{@render error()}
			<Button type="submit" variant="primary" size="lg" block disabled={s.busy}>
				{m.moveInPrepare()}
			</Button>
		</form>
		{@render cancel()}
	{:else if stage.name === 'verify-email'}
		<h2>{m.moveInVerifyTitle()}</h2>
		<p>{m.moveInVerifyNote({ email: s.account?.email ?? '' })}</p>
		<form onsubmit={(event) => submitCode(event, (value) => flow.verifyEmail(value))}>
			{@render codeField()}
			{@render error()}
			<Button type="submit" variant="primary" size="lg" block disabled={s.busy || !code.trim()}>
				{m.moveInContinue()}
			</Button>
		</form>
		<Button variant="ghost" disabled={s.busy} onclick={() => flow.resendEmail()}>
			{m.moveInResend()}
		</Button>
		{@render cancel()}
	{:else if stage.name === 'copying'}
		<h2>{m.moveInCopyingTitle()}</h2>
		<p>{m.moveInCopyingNote()}</p>
		<ul class="progress" aria-live="polite">
			{#each COPY_STEPS as step (step)}
				{@const state = stepState(step, COPY_STEPS, stage.step)}
				<li class={state}>
					<span class="dot" aria-hidden="true">{state === 'done' ? '✓' : ''}</span>
					{copyText[step]()}
					{#if step === 'blobs' && stage.step === 'blobs' && stage.total}
						<span class="count"
							>{m.moveInCopyBlobsProgress({ done: stage.done ?? 0, total: stage.total })}</span
						>
					{/if}
				</li>
			{/each}
		</ul>
		{#if s.error}
			{@render error()}
			<Button variant="primary" size="lg" block onclick={() => flow.retryCopy()}>
				{m.moveInRetry()}
			</Button>
			{@render cancel()}
		{/if}
	{:else if stage.name === 'plc-code'}
		<h2>{m.moveInPlcTitle()}</h2>
		<p>{m.moveInPlcNote()}</p>
		<form onsubmit={(event) => submitCode(event, (value) => flow.submitPlcCode(value))}>
			{@render codeField()}
			{@render error()}
			<Button type="submit" variant="primary" size="lg" block disabled={s.busy || !code.trim()}>
				{m.moveInContinue()}
			</Button>
		</form>
		<Button variant="ghost" disabled={s.busy} onclick={() => flow.resendPlcCode()}>
			{m.moveInResend()}
		</Button>
		{@render cancel()}
	{:else if stage.name === 'confirm'}
		<h2>{m.moveInConfirmTitle()}</h2>
		<p class="warning">{m.moveInConfirmLead()}</p>
		<ul class="confirm-list">
			<li class="warning">{m.moveInConfirmLogin()}</li>
			<li class="warning">
				{#if s.source?.handle === s.account?.handle}
					{m.moveInConfirmHandleSame({ handle: s.account?.handle ?? '' })}
				{:else}
					{m.moveInConfirmHandle({ from: s.source?.handle ?? '', to: s.account?.handle ?? '' })}
				{/if}
			</li>
			<li class:warning={s.missingBlobs > 0}>
				{s.missingBlobs > 0
					? m.moveInConfirmMissing({ count: s.missingBlobs })
					: m.moveInConfirmAllCopied()}
			</li>
			{#if !s.preferencesCopied}<li>{m.moveInConfirmPrefsFailed()}</li>{/if}
			<li>{m.moveInConfirmRelogin()}</li>
		</ul>
		{@render error()}
		<Button variant="danger" size="lg" block disabled={s.busy} onclick={() => flow.finish()}>
			{m.moveInConfirm()}
		</Button>
		{@render cancel()}
	{:else if stage.name === 'finishing'}
		<h2>{m.moveInFinishingTitle()}</h2>
		<p>{s.error ? m.moveInFinishFailed() : m.moveInFinishingNote()}</p>
		<ul class="progress" aria-live="polite">
			{#each FINISH_STEPS as step (step)}
				{@const state = s.finished[step] ? 'done' : step === stage.step ? 'now' : 'later'}
				<li class={state} class:failed={state === 'now' && s.error}>
					<span class="dot" aria-hidden="true">{state === 'done' ? '✓' : ''}</span>
					{finishText[step]()}
				</li>
			{/each}
		</ul>
		{#if s.error}
			{@render error()}
			<Button variant="primary" size="lg" block disabled={s.busy} onclick={() => flow.finish()}>
				{m.moveInRetry()}
			</Button>
			{@render cancel()}
		{/if}
	{:else if stage.name === 'done'}
		<h2>{m.moveInDoneTitle()}</h2>
		<p>{m.moveInDoneNote({ handle: s.account?.handle ?? '' })}</p>
		<Button variant="primary" size="lg" block href="/login" data-sveltekit-reload>
			{m.moveInDoneLogin()}
		</Button>
	{:else if stage.name === 'cancelled'}
		<h2>{m.moveInCancelledTitle()}</h2>
		<p>{m.moveInCancelledNote()}</p>
		<Button variant="secondary" size="lg" block onclick={restart}>{m.moveInRestart()}</Button>
	{/if}
</section>

{#snippet codeField()}
	<label>
		{m.moveInCodeLabel()}
		<input
			bind:value={code}
			autocomplete="one-time-code"
			autocapitalize="characters"
			spellcheck="false"
			required
		/>
	</label>
{/snippet}

{#snippet error()}
	{#if s.error}<p class="error" role="alert">{errorText[s.error]()}</p>{/if}
{/snippet}

{#snippet cancel()}
	{#if canCancel}
		<Button class="cancel" variant="ghost" disabled={s.busy} onclick={() => flow.cancel()}>
			{m.moveInCancel()}
		</Button>
	{/if}
{/snippet}

<style>
	.move-in-card {
		width: min(560px, 100%);
		padding: 32px;
		text-align: start;
		display: grid;
		gap: 16px;
	}
	.move-in-head {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.move-in-head .mark {
		width: 36px;
		height: 36px;
	}
	.move-in-head h1 {
		margin: 0;
		font-size: 24px;
		font-weight: 600;
		line-height: 1.3;
	}
	h2 {
		margin: 0;
		font-size: 18px;
		font-weight: 600;
		line-height: 1.4;
	}
	.move-in-card p {
		margin: 0;
		font-size: 14px;
		text-wrap: pretty;
	}
	.lead {
		color: var(--text);
	}
	.steps {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.steps li {
		display: grid;
		justify-items: center;
		gap: 4px;
		color: var(--text-muted);
		font-size: 12px;
		text-align: center;
	}
	.steps .dot {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border: 1px solid var(--line-strong);
		border-radius: 50%;
		font-size: 12px;
	}
	.steps .done .dot {
		border-color: var(--accent);
		color: var(--accent-strong);
	}
	.steps .now {
		color: var(--text-strong);
		font-weight: 600;
	}
	.steps .now .dot {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--surface-1);
	}
	.note {
		display: grid;
		gap: 6px;
		padding: 14px 16px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--bg-inset);
	}
	.note h2 {
		font-size: 15px;
	}
	.note ul,
	.confirm-list {
		display: grid;
		gap: 6px;
		margin: 0;
		padding-inline-start: 1.2em;
		color: var(--text-muted);
		font-size: 14px;
		line-height: 1.6;
	}
	.trust {
		border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
	}
	form {
		display: grid;
		gap: 16px;
	}
	.move-in-card label {
		margin: 0;
	}
	.hint {
		color: var(--text-muted);
		font-size: 13px;
		font-weight: 400;
		line-height: 1.5;
	}
	.error {
		color: var(--danger);
	}
	.move-in-card .warning {
		color: var(--danger);
		font-weight: 600;
	}
	.progress {
		display: grid;
		gap: 10px;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 14px;
	}
	.progress li {
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--text-muted);
	}
	.progress .dot {
		display: grid;
		place-items: center;
		flex: none;
		width: 20px;
		height: 20px;
		border: 1px solid var(--line-strong);
		border-radius: 50%;
		font-size: 11px;
	}
	.progress .done {
		color: var(--text);
	}
	.progress .done .dot {
		border-color: var(--accent);
		color: var(--accent-strong);
	}
	.progress .now {
		color: var(--text-strong);
		font-weight: 600;
	}
	.progress .now .dot {
		border: 2px solid var(--accent);
		border-inline-end-color: transparent;
		animation: spin 1s linear infinite;
	}
	.progress .failed .dot {
		border-color: var(--danger);
		animation: none;
	}
	.count {
		margin-inline-start: auto;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
		font-weight: 400;
	}
	.move-in-card :global(.cancel) {
		justify-self: start;
		min-block-size: 44px;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.progress .now .dot {
			animation: none;
		}
	}
	@media (max-width: 767px) {
		.move-in-card {
			margin-block: 0 16px;
			padding: 20px 16px;
			border: 0;
			background: transparent;
		}
		.move-in-head .mark {
			display: none;
		}
		/* 狭い幅では今の手順の名前だけを見せる。ほかの名前は読み上げにだけ残す。 */
		.steps li:not(.now) .label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		.steps .now .label {
			white-space: nowrap;
		}
	}
</style>
