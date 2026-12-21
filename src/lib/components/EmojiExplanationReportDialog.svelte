<script lang="ts">
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import {
		ApiRequestError,
		EMOJI_EXPLANATION_HINT_MAX,
		isAuthorizationError,
		reportEmojiExplanation,
		type EmojiExplanationReportReason,
	} from '$lib/api/appview';
	import type { EmojiView } from '$lib/api/types';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import BluemojiMedia from './BluemojiMedia.svelte';
	import Button from './Button.svelte';

	/** 絵文字の解説の報告（EMOJI-12）。ログイン中だけ開く。 */
	let { emoji, onclose }: { emoji: EmojiView; onclose: () => void } = $props();

	const reasons: { id: EmojiExplanationReportReason; label: () => string }[] = [
		{ id: 'wrongOrigin', label: m.emojiExplanationReportWrongOrigin },
		{ id: 'hurtful', label: m.emojiExplanationReportHurtful },
		{ id: 'other', label: m.emojiExplanationReportOther },
	];
	let reason = $state<EmojiExplanationReportReason>();
	let hint = $state('');
	let busy = $state(false);
	let sent = $state(false);
	let error = $state('');
	let dialog = $state<HTMLElement>();
	const owner = get(session)?.did;

	// 送る前にアカウントが変わったら閉じる（別の人の報告として送らない）。
	$effect(() => {
		if ($session?.did !== owner) onclose();
	});

	onMount(() => {
		const previousFocus = document.activeElement;
		dialog?.focus({ preventScroll: true });
		return () => {
			if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
				previousFocus.focus({ preventScroll: true });
		};
	});

	async function submit() {
		if (!reason || busy) return;
		busy = true;
		error = '';
		try {
			await reportEmojiExplanation({ emoji: emoji.uri, reason, hint });
			sent = true;
		} catch (cause) {
			if (isAuthorizationError(cause)) error = m.reportAuthorizationNeeded();
			else if (cause instanceof ApiRequestError && cause.status === 429)
				error = m.reportRateLimited();
			else if (cause instanceof ApiRequestError && cause.status === 404)
				error = m.emojiExplanationReportGone();
			else error = m.reportFailed();
		} finally {
			busy = false;
		}
	}

	function keydown(event: KeyboardEvent) {
		// 変換の取り消しの Esc で、書きかけの記入ごと閉じない。
		if (event.isComposing) return;
		if (event.key === 'Escape' && !busy) onclose();
	}
	// 記入欄の文字を選ぶドラッグが外側で終わると click は背景に届くので、押し始めも背景のときだけ閉じる。
	let pressedBackdrop = false;
	function backdropPointerDown(event: PointerEvent) {
		pressedBackdrop = event.target === event.currentTarget;
	}
	function backdropClick(event: MouseEvent) {
		if (pressedBackdrop && event.target === event.currentTarget && !busy) onclose();
	}
</script>

<svelte:window onkeydown={keydown} />
<div
	class="report-backdrop"
	role="presentation"
	onpointerdown={backdropPointerDown}
	onclick={backdropClick}
>
	<div
		class="report-dialog"
		role="dialog"
		aria-modal="true"
		aria-labelledby="explanation-report-title"
		tabindex="-1"
		bind:this={dialog}
	>
		{#if sent}
			<h2 id="explanation-report-title">{m.emojiExplanationReportDoneTitle()}</h2>
			<p class="note">{m.emojiExplanationReportDoneBody()}</p>
			<div class="actions">
				<Button variant="primary" type="button" onclick={onclose}>{m.close()}</Button>
			</div>
		{:else}
			<header>
				<h2 id="explanation-report-title">{m.emojiExplanationReportTitle()}</h2>
				<div class="target">
					<BluemojiMedia class="target-image" {emoji} loading="eager" nameTitle={false} />
					<strong>:{displayEmojiName(emoji.name)}:</strong>
				</div>
				<p class="note">{m.emojiExplanationReportNote()}</p>
			</header>
			<fieldset>
				<legend>{m.emojiExplanationReportReasonLabel()}</legend>
				{#each reasons as option (option.id)}
					<label class="option">
						<input
							type="radio"
							name="explanation-report-reason"
							value={option.id}
							bind:group={reason}
						/>
						<span>{option.label()}</span>
					</label>
				{/each}
			</fieldset>
			<div class="hint">
				<label for="explanation-report-hint">{m.emojiExplanationReportHintLabel()}</label>
				<p class="note" id="explanation-report-hint-note">{m.emojiExplanationReportHintNote()}</p>
				<textarea
					id="explanation-report-hint"
					bind:value={hint}
					rows="3"
					maxlength={EMOJI_EXPLANATION_HINT_MAX}
					placeholder={m.emojiExplanationReportHintPlaceholder()}
					aria-describedby="explanation-report-hint-note"
					disabled={busy}
				></textarea>
			</div>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<div class="actions">
				<Button variant="secondary" type="button" disabled={busy} onclick={onclose}
					>{m.cancel()}</Button
				>
				<Button variant="primary" type="button" disabled={!reason || busy} onclick={submit}
					>{busy ? m.emojiExplanationReportSending() : m.emojiExplanationReportSubmit()}</Button
				>
			</div>
		{/if}
	</div>
</div>

<style>
	.report-backdrop {
		position: fixed;
		inset: 0;
		/* 絵文字のメニュー（160）や解説（170）より上に出す。 */
		z-index: 180;
		display: grid;
		place-items: center;
		padding: 16px;
		background: color-mix(in srgb, var(--bg) 82%, #000);
	}
	.report-dialog {
		display: grid;
		gap: 16px;
		inline-size: min(100%, 400px);
		max-block-size: calc(100dvh - 32px);
		overflow-y: auto;
		padding: 20px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		box-shadow: var(--shadow-pop);
	}
	.report-dialog:focus {
		outline: none;
	}
	header {
		display: grid;
		gap: 8px;
	}
	h2 {
		margin: 0;
		font-size: 1.05rem;
	}
	.target {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text-sub);
		font-size: 0.85rem;
		overflow-wrap: anywhere;
	}
	.target :global(.target-image) {
		display: inline-flex;
		flex: none;
		block-size: 32px;
		min-inline-size: 32px;
	}
	.target :global(.target-image img) {
		inline-size: auto;
		block-size: 100%;
		object-fit: contain;
	}
	.note {
		margin: 0;
		color: var(--text-faint);
		font-size: 0.82rem;
		line-height: 1.6;
	}
	fieldset {
		display: grid;
		gap: 4px;
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		margin-block-end: 4px;
		padding: 0;
		color: var(--text-sub);
		font-size: 0.82rem;
		font-weight: 700;
	}
	/* 絵文字ページの label・input の一括スタイル（routes/styles/base.css）に負けないよう、詳細度を上げる。 */
	.report-dialog .option {
		display: flex;
		align-items: center;
		gap: 10px;
		min-block-size: 44px;
		margin: 0;
		padding: 4px 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
		color: var(--text);
		font-size: 0.9rem;
		font-weight: 400;
		cursor: pointer;
	}
	.option:hover,
	.option:has(input:checked) {
		background: var(--bg);
	}
	.option:has(input:checked) {
		border-color: var(--accent-strong);
	}
	.report-dialog .option input {
		flex: none;
		inline-size: auto;
		min-inline-size: 0;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
		accent-color: var(--accent-strong);
	}
	.report-dialog .option input:focus-visible {
		outline: 2px solid var(--accent-strong);
		outline-offset: 2px;
	}
	.hint {
		display: grid;
		gap: 4px;
	}
	.report-dialog .hint label {
		display: block;
		margin: 0;
		color: var(--text-sub);
		font-size: 0.82rem;
		font-weight: 700;
	}
	.report-dialog .hint textarea {
		inline-size: 100%;
		min-block-size: 80px;
		margin-block-start: 4px;
		padding: 8px 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		/* 16px 未満だと iOS Safari がフォーカス時に画面を拡大する。 */
		font-size: 16px;
		resize: vertical;
	}
	.report-dialog .hint textarea:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
	}
	.error {
		margin: 0;
		color: var(--danger);
		font-size: 0.85rem;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
</style>
