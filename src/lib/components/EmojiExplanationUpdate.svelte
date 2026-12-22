<script lang="ts">
	import { getEmojiExplanationHistory } from '$lib/api/appview';
	import type {
		EmojiExplanationHistoryView,
		EmojiExplanationUpdateView,
		ReplacedEmojiExplanation,
	} from '$lib/api/types';
	import { explanationText } from '$lib/emoji/explanations';
	import { dateLocale, i18n, m } from '$lib/i18n/i18n.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * コメント一覧の「解説が更新されました」の区切り（EMOJI-18）。置き換わった版ごとに、
	 * 開いたときに初めて本文を引く。今の解説と取り違えないよう、控えめな見た目で出す。
	 */
	let { emojiUri, update }: { emojiUri: string; update: EmojiExplanationUpdateView } = $props();

	type Loaded =
		| { status: 'loading' }
		| { status: 'loaded'; view: EmojiExplanationHistoryView }
		| { status: 'failed' };
	let open = $state(new Set<string>());
	let loaded = $state(new Map<string, Loaded>());

	const formatDay = (iso: string) =>
		new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'medium' }).format(new Date(iso));
	const period = (version: ReplacedEmojiExplanation) =>
		m.emojiPreviousExplanationPeriod({
			from: formatDay(version.publishedAt),
			to: formatDay(version.replacedAt),
		});

	function setLoaded(cid: string, state: Loaded) {
		const next = new Map(loaded);
		next.set(cid, state);
		loaded = next;
	}

	async function load(cid: string) {
		setLoaded(cid, { status: 'loading' });
		try {
			setLoaded(cid, { status: 'loaded', view: await getEmojiExplanationHistory(emojiUri, cid) });
		} catch {
			// 今の版・解説が無くなった絵文字は NotFound。通信の失敗と同じく、本文を出さず試し直せるようにする。
			setLoaded(cid, { status: 'failed' });
		}
	}

	function toggle(cid: string) {
		const next = new Set(open);
		if (next.has(cid)) next.delete(cid);
		else {
			next.add(cid);
			const state = loaded.get(cid);
			if (!state || state.status === 'failed') void load(cid);
		}
		open = next;
	}

	const bodyOf = (view: EmojiExplanationHistoryView) => {
		const version = view.long ?? view.short;
		if (!version) return '';
		return (
			explanationText(version, i18n.locale) || explanationText(view.short ?? version, i18n.locale)
		);
	};
</script>

<li class="explanation-update" data-testid="emoji-explanation-update">
	<p class="update-label">{m.emojiExplanationUpdated()}</p>
	<ul class="versions">
		{#each update.replaced as version (version.cid)}
			{@const state = loaded.get(version.cid)}
			{@const withdrawn = version.withdrawn || (state?.status === 'loaded' && state.view.withdrawn)}
			<li class="version">
				{#if withdrawn}
					<p class="withdrawn">{m.emojiPreviousExplanationWithdrawn()}</p>
				{:else}
					<button
						type="button"
						class="version-toggle"
						aria-expanded={open.has(version.cid)}
						onclick={() => toggle(version.cid)}
					>
						<span class="chevron" class:open={open.has(version.cid)} aria-hidden="true"
							><Icon name="chevron" size={14} /></span
						>
						<span class="version-title">{m.emojiPreviousExplanation()}</span>
						<span class="version-period">{period(version)}</span>
					</button>
					{#if open.has(version.cid)}
						<div class="previous" data-testid="emoji-previous-explanation">
							<p class="not-current">{m.emojiPreviousExplanationNotCurrent()}</p>
							{#if version.previousImage || (state?.status === 'loaded' && state.view.previousImage)}
								<p class="previous-image">{m.emojiPreviousExplanationPreviousImage()}</p>
							{/if}
							{#if !state || state.status === 'loading'}
								<p class="status">{m.emojiPreviousExplanationLoading()}</p>
							{:else if state.status === 'failed' || !bodyOf(state.view)}
								<p class="status" role="alert">{m.emojiPreviousExplanationLoadFailed()}</p>
								<button type="button" class="retry" onclick={() => load(version.cid)}
									>{m.retry()}</button
								>
							{:else}
								<p class="previous-text">{bodyOf(state.view)}</p>
							{/if}
						</div>
					{/if}
				{/if}
			</li>
		{/each}
	</ul>
</li>

<style>
	.explanation-update {
		display: grid;
		gap: 0.35rem;
		list-style: none;
		padding-block: 0.4rem;
	}
	/* 区切り線の上に文言を載せ、コメントの流れを切っていることを見せる。 */
	.update-label {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin: 0;
		color: var(--text-muted);
		font-size: 0.75rem;
	}
	.update-label::before,
	.update-label::after {
		content: '';
		flex: 1;
		border-top: 1px dashed var(--line-strong);
	}
	.versions {
		display: grid;
		gap: 0.3rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.version-toggle {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.2rem 0.4rem;
		min-block-size: 32px;
		padding: 0.15rem 0.4rem;
		border: 0;
		border-radius: var(--r-sm, 6px);
		background: none;
		color: var(--text-sub);
		font-size: 0.8rem;
		text-align: start;
	}
	.version-toggle:hover {
		background: var(--surface-2, var(--bg));
	}
	.chevron {
		display: inline-flex;
		transition: transform 0.14s ease;
	}
	.chevron.open {
		transform: rotate(90deg);
	}
	.version-title {
		font-weight: 700;
	}
	.version-period {
		color: var(--text-faint);
	}
	/* 今の解説（実線の枠）と見分けるため、点線・控えめな地と文字にする。 */
	.previous {
		display: grid;
		gap: 0.3rem;
		margin: 0.1rem 0 0.2rem 0.4rem;
		padding: 0.6rem 0.75rem;
		border: 1px dashed var(--line-strong);
		border-radius: var(--r-md);
		background: var(--bg);
		color: var(--text-sub);
		font-size: 0.82rem;
	}
	.previous p {
		margin: 0;
	}
	.not-current {
		color: var(--text-muted);
		font-size: 0.75rem;
		font-weight: 700;
	}
	.previous-image,
	.status {
		color: var(--text-muted);
		font-size: 0.75rem;
	}
	.previous-text {
		line-height: 1.7;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.withdrawn {
		margin: 0;
		padding: 0.15rem 0.4rem;
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.retry {
		justify-self: start;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent-strong);
		font-size: 0.75rem;
	}
	.retry:hover {
		text-decoration: underline;
	}
</style>
