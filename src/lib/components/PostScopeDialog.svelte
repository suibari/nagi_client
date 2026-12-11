<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { onMount } from 'svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { POST_SCOPES, type PostScope } from '$lib/post/scope';
	import type { BskyGateSettings } from '$lib/bsky/gates';
	import { DIARY_REPLY_GATES, NAGI_REPLY_GATES, type NagiReplyGate } from '$lib/post/reply-gate';
	import BskyGateControls from './bsky/BskyGateControls.svelte';
	import Icon from './shell/Icon.svelte';

	let {
		scope,
		externalEligible,
		externalDisabledReason,
		kossoriDisabled = false,
		kossoriDisabledReason = '',
		listDisabled = true,
		listDisabledReason = '',
		onselect,
		onclose,
		bskyGates = $bindable(),
		bskyReplyApplicable = true,
		scopeLocked = false,
		scopeLockedReason = '',
		replyGate = $bindable(),
		silentReply = $bindable(),
		replyToBot = false,
		diary = false,
	}: {
		scope: PostScope;
		externalEligible: boolean;
		externalDisabledReason: string;
		/** ブログは公開レコードなので、こっそりを選ばせない。 */
		kossoriDisabled?: boolean;
		kossoriDisabledReason?: string;
		/** PDS が Spaces に未対応・確認中・ブログ・3行日記など、リストを選べないとき（POST-14）。 */
		listDisabled?: boolean;
		listDisabledReason?: string;
		onselect: (scope: PostScope) => void;
		onclose: () => void;
		/** Bluesky にも出すときの、返信できる人と引用の可否（BSKY-12）。 */
		bskyGates?: BskyGateSettings;
		/** 返信として出すときは、返信の制限が効かないので選ばせない。 */
		bskyReplyApplicable?: boolean;
		/** こっそりスレッドへの返信など、公開範囲を変えられないとき。返信の設定は選べる。 */
		scopeLocked?: boolean;
		scopeLockedReason?: string;
		/** Nagi で返信できる人（POST-10）。編集では渡さない。 */
		replyGate?: NagiReplyGate;
		/** サイレントリプライ（POST-12）。返信のときだけ渡す。 */
		silentReply?: boolean;
		replyToBot?: boolean;
		/** 3行日記の入力。返信できる人の選択肢を日記レコードで表せるものに絞る。 */
		diary?: boolean;
	} = $props();

	const uid = $props.id();
	const replyGateLabel = (value: NagiReplyGate) =>
		({
			everyone: m.replyEveryone(),
			human: m.nagiReplyHuman(),
			bot: m.nagiReplyBot(),
			nobody: m.replyNobody(),
		})[value];
	const replyGateOptions = $derived(diary ? DIARY_REPLY_GATES : NAGI_REPLY_GATES);

	let dialog = $state<HTMLDivElement>();

	const disabledFor = (value: PostScope) =>
		(scopeLocked && value !== scope) ||
		(value === 'external' && !externalEligible) ||
		(value === 'kossori' && kossoriDisabled) ||
		(value === 'list' && listDisabled);

	const reasonFor = (value: PostScope) =>
		scopeLocked
			? scopeLockedReason
			: value === 'kossori'
				? kossoriDisabledReason
				: value === 'list'
					? listDisabledReason
					: externalDisabledReason;

	const labelFor = (value: PostScope) =>
		value === 'kossori'
			? m.postScopeKossori()
			: value === 'list'
				? m.postScopeList()
				: value === 'feed'
					? m.postScopeFeed()
					: m.postScopeBluesky();

	const detailFor = (value: PostScope) =>
		value === 'kossori'
			? m.postScopeKossoriDetail()
			: value === 'list'
				? m.postScopeListDetail()
				: value === 'feed'
					? m.postScopeFeedDetail()
					: m.postScopeBlueskyDetail();

	const iconFor = (value: PostScope) =>
		value === 'kossori'
			? 'hide'
			: value === 'list'
				? 'lock'
				: value === 'feed'
					? 'home'
					: 'bluesky';

	function select(value: PostScope) {
		if (disabledFor(value)) return;
		onselect(value);
	}

	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			onclose();
			return;
		}
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		// ゲージなので左右キーで段階を動かせるようにする。無効な段はまたがずに止める。
		event.preventDefault();
		const step = event.key === 'ArrowRight' ? 1 : -1;
		const next = POST_SCOPES[POST_SCOPES.indexOf(scope) + step];
		if (next) select(next);
	}

	function backdropClick(event: MouseEvent) {
		if (event.target === event.currentTarget) onclose();
	}

	onMount(() => dialog?.focus());
</script>

<svelte:window onkeydown={keydown} />
<div class="scope-backdrop" role="presentation" onclick={backdropClick}>
	<div
		bind:this={dialog}
		class="scope-dialog"
		role="dialog"
		aria-modal="true"
		aria-labelledby="post-scope-title"
		tabindex="-1"
	>
		<header>
			<h2 id="post-scope-title">{m.postScopeTitle()}</h2>
			<button
				class="icon-action"
				type="button"
				aria-label={m.close()}
				title={m.close()}
				onclick={onclose}><Icon name="close" size={18} /></button
			>
		</header>

		<div class="gauge" role="radiogroup" aria-labelledby="post-scope-title">
			<div class="gauge-track" aria-hidden="true">
				<span
					class="gauge-fill"
					style={`width: ${(POST_SCOPES.indexOf(scope) / (POST_SCOPES.length - 1)) * 100}%`}
				></span>
			</div>
			{#each POST_SCOPES as value (value)}
				<button
					class="gauge-step"
					class:selected={scope === value}
					class:reached={POST_SCOPES.indexOf(value) <= POST_SCOPES.indexOf(scope)}
					type="button"
					role="radio"
					aria-checked={scope === value}
					disabled={disabledFor(value)}
					title={disabledFor(value) ? reasonFor(value) : labelFor(value)}
					onclick={() => select(value)}
				>
					<span class="gauge-dot"><Icon name={iconFor(value)} size={15} /></span>
					<span class="gauge-label">{labelFor(value)}</span>
				</button>
			{/each}
		</div>

		<p class="scope-detail">{detailFor(scope)}</p>
		{#if scopeLocked && scopeLockedReason}
			<p class="scope-note">{scopeLockedReason}</p>
		{:else if kossoriDisabled && kossoriDisabledReason}
			<p class="scope-note">{kossoriDisabledReason}</p>
		{/if}
		{#if !scopeLocked && listDisabled && listDisabledReason}
			<p class="scope-note">{listDisabledReason}</p>
		{/if}
		{#if !externalEligible && externalDisabledReason}
			<p class="scope-note">{externalDisabledReason}</p>
		{/if}

		{#if replyGate !== undefined}
			<section class="scope-nagi-reply" aria-label={m.nagiReplyGateTitle()}>
				<h3>{m.nagiReplyGateTitle()}</h3>
				<label class="scope-row" for={`${uid}-reply-gate`}>
					<span>{m.replyAudience()}</span>
					<select
						id={`${uid}-reply-gate`}
						value={replyGate}
						onchange={(event) => {
							replyGate = event.currentTarget.value as NagiReplyGate;
						}}
					>
						{#each replyGateOptions as value (value)}
							<option {value}>{replyGateLabel(value)}</option>
						{/each}
					</select>
				</label>
				<p class="scope-note">{m.nagiReplyGateNote()}</p>
				{#if silentReply !== undefined}
					<label class="scope-row scope-check">
						<input
							type="checkbox"
							checked={silentReply}
							onchange={(event) => (silentReply = event.currentTarget.checked)}
						/>
						<span class="scope-check-text">
							<span>{m.silentReplyLabel()}</span>
							<small>{replyToBot ? m.silentReplyToBotDetail() : m.silentReplyDetail()}</small>
						</span>
					</label>
				{/if}
			</section>
		{/if}

		{#if scope === 'external' && externalEligible && bskyGates}
			<section class="scope-bsky-gates" aria-label={m.bskyGatesTitle()}>
				<h3>{m.bskyGatesTitle()}</h3>
				<BskyGateControls bind:settings={bskyGates} replyApplicable={bskyReplyApplicable} />
			</section>
		{/if}

		<div class="scope-actions">
			<Button variant="primary" type="button" onclick={onclose}>{m.postScopeDone()}</Button>
		</div>
	</div>
</div>

<style>
	.scope-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 16px;
		background: color-mix(in srgb, var(--bg) 82%, #000);
	}

	.scope-dialog {
		display: flex;
		flex-direction: column;
		gap: 14px;
		width: min(100%, 460px);
		padding: 18px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		box-shadow: var(--shadow-pop);
	}

	.scope-nagi-reply,
	.scope-bsky-gates {
		display: grid;
		gap: 8px;
		padding-top: 12px;
		border-top: 1px solid var(--line);
	}
	.scope-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		color: var(--text-sub);
		font-size: 13px;
	}
	.scope-row select {
		min-height: 32px;
		padding: 4px 8px;
		border: 1px solid var(--line);
		border-radius: var(--r-sm);
		background: var(--surface-1);
		color: var(--text);
		font: inherit;
	}
	.scope-check {
		justify-content: flex-start;
		align-items: flex-start;
	}
	.scope-check input {
		margin-top: 3px;
	}
	.scope-check-text {
		display: grid;
		gap: 2px;
	}
	.scope-check-text small {
		color: var(--text-faint);
		font-size: 0.74rem;
	}
	.scope-nagi-reply h3,
	.scope-bsky-gates h3 {
		margin: 0;
		color: var(--text-muted);
		font-size: 12px;
		font-weight: 700;
	}

	.scope-dialog:focus {
		outline: none;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding-bottom: 10px;
		border-bottom: 1px solid var(--line);
	}

	h2 {
		margin: 0;
		font-size: 0.95rem;
	}

	.gauge {
		position: relative;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
		padding-top: 4px;
	}

	/* ドットの中心（各列の中央）どうしを結ぶ線。両端の余白は 1/6 ずつ。 */
	.gauge-track {
		position: absolute;
		top: 20px;
		right: 16.67%;
		left: 16.67%;
		height: 3px;
		border-radius: var(--radius-pill);
		background: var(--line);
	}

	.gauge-fill {
		display: block;
		height: 100%;
		border-radius: var(--radius-pill);
		background: var(--accent);
		transition: width 0.18s ease;
	}

	.gauge-step {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--text-muted);
		font-size: 0.72rem;
		font-weight: 700;
		line-height: 1.3;
		text-align: center;
	}

	.gauge-step:disabled {
		opacity: 0.4;
	}

	.gauge-dot {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border: 2px solid var(--line-strong);
		border-radius: 50%;
		background: var(--bg-raised);
		color: var(--text-faint);
		transition:
			border-color 0.18s ease,
			color 0.18s ease;
	}

	.gauge-step.reached:not(:disabled) .gauge-dot {
		border-color: var(--accent);
		color: var(--accent-strong);
	}

	.gauge-step.selected .gauge-dot {
		background: var(--accent-soft);
	}

	.gauge-step.selected .gauge-label {
		color: var(--text);
	}

	.gauge-label {
		display: block;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.scope-detail {
		margin: 0;
		padding: 10px 12px;
		border-radius: var(--r-md);
		background: var(--surface-2);
		color: var(--text-muted);
		font-size: 0.8rem;
		line-height: 1.6;
	}

	.scope-note {
		margin: 0;
		color: var(--text-faint);
		font-size: 0.74rem;
	}

	.scope-actions {
		display: flex;
		justify-content: flex-end;
	}
</style>
