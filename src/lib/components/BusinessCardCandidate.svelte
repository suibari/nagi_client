<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import BusinessCard from '$lib/components/BusinessCard.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import type { BusinessCardCandidateView, ProfileDetail } from '$lib/api/types';
	import { cardFromCandidate } from '$lib/card/data';
	import { acceptCandidate, stopBusinessCard, type CandidateDecision } from '$lib/card/candidate';
	import { i18n, m } from '$lib/i18n/i18n.svelte';

	/**
	 * 名刺の候補と「これにする／名刺を非表示にする」（NOTIFY-18・PROFILE-25）。
	 * 通知の一覧と設定の名刺のページの両方で使う。
	 */
	let {
		candidate,
		profile,
		hasCurrentCard = false,
		ondecided,
	}: {
		candidate: BusinessCardCandidateView;
		/** 名前・アバター・登録日を借りる本人のプロフィール。 */
		profile: Pick<ProfileDetail, 'did' | 'handle' | 'displayName' | 'avatar' | 'joinedAt'>;
		/** 今出している名刺があるか。非表示にするときの説明を変える。 */
		hasCurrentCard?: boolean;
		ondecided: (decision: CandidateDecision) => void;
	} = $props();

	const data = $derived(cardFromCandidate(profile, candidate, i18n.locale, location.origin));
	const comment = $derived(candidate[i18n.locale].comment);
	let busy = $state<'accept' | 'stop' | null>(null);
	let confirmingStop = $state(false);
	let error = $state('');

	async function accept() {
		if (busy) return;
		busy = 'accept';
		error = '';
		try {
			const { decision } = await acceptCandidate(profile.did, candidate.id);
			ondecided(decision);
		} catch {
			error = m.cardCandidateSaveFailed();
		} finally {
			busy = null;
		}
	}

	async function stop() {
		if (busy) return;
		busy = 'stop';
		error = '';
		try {
			const { decision } = await stopBusinessCard(profile.did);
			ondecided(decision);
		} catch {
			error = m.cardCandidateSaveFailed();
		} finally {
			busy = null;
		}
	}
</script>

<div class="card-candidate">
	{#if data}
		<BusinessCard {data} size="compact" />
	{/if}
	{#if comment}
		<div class="card-candidate-comment">
			<p class="card-candidate-label">{m.cardCandidateCommentLabel()}</p>
			<p>{comment}</p>
		</div>
	{/if}
	<p class="card-candidate-note">{m.cardCandidateNote()}</p>
	{#if confirmingStop}
		<div class="card-candidate-confirm" role="group" aria-label={m.cardCandidateStop()}>
			<p>
				{hasCurrentCard ? m.cardCandidateStopConfirmWithCard() : m.cardCandidateStopConfirm()}
			</p>
			<div class="card-candidate-actions">
				<Button variant="danger" size="sm" disabled={busy !== null} onclick={stop}>
					{m.cardCandidateStopConfirmButton()}
				</Button>
				<Button
					variant="secondary"
					size="sm"
					disabled={busy !== null}
					onclick={() => (confirmingStop = false)}
				>
					{m.cancel()}
				</Button>
				{#if busy === 'stop'}<Spinner inline size="sm" />{/if}
			</div>
		</div>
	{:else}
		<div class="card-candidate-actions">
			<Button variant="primary" size="sm" disabled={busy !== null} onclick={accept}>
				{m.cardCandidateAccept()}
			</Button>
			<Button
				variant="secondary"
				size="sm"
				disabled={busy !== null}
				onclick={() => (confirmingStop = true)}
			>
				{m.cardCandidateStop()}
			</Button>
			{#if busy === 'accept'}<Spinner inline size="sm" />{/if}
		</div>
	{/if}
	{#if error}<p class="settings-error" role="alert">{error}</p>{/if}
</div>

<style>
	.card-candidate {
		display: grid;
		gap: 10px;
		min-width: 0;
	}
	.card-candidate-comment {
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--surface-2);
		font-size: 13px;
		line-height: 1.6;
	}
	.card-candidate-comment p {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.card-candidate-comment .card-candidate-label {
		margin-bottom: 2px;
		color: var(--text-muted);
		font-size: 12px;
		font-weight: 700;
	}
	.card-candidate-note {
		margin: 0;
		color: var(--text-muted);
		font-size: 12px;
		line-height: 1.6;
	}
	.card-candidate-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.card-candidate-confirm {
		display: grid;
		gap: 8px;
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
	}
	.card-candidate-confirm p {
		margin: 0;
		font-size: 13px;
		line-height: 1.6;
	}
</style>
