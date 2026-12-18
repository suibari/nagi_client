<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import {
		languageName,
		languagePreferences,
		normalizeSupportedLanguage,
	} from '$lib/i18n/languagePreferences.svelte';
	import {
		buildExternalTranslationUrl,
		translationProviderName,
	} from '$lib/i18n/translationProviders';
	import type { Facet, LinkCardView, PostImage } from '$lib/api/types';
	import RichText from './RichText.svelte';
	import Icon from './shell/Icon.svelte';
	import { isTranslationCandidate, postTranslations } from '$lib/i18n/postTranslations.svelte';
	import { reapplyTranslationFacets } from '$lib/i18n/translationFacets';

	let {
		uri,
		cid,
		text,
		langs,
		facets,
		collapsed = false,
		disabled = false,
		clampLines,
		onoverflowchange,
		collapseToggle,
		translatedText,
		plain = false,
		images,
		linkCards,
		collapsedMaxImages,
	}: {
		uri: string;
		cid: string;
		text: string;
		langs?: string[];
		facets?: Facet[];
		collapsed?: boolean;
		disabled?: boolean;
		clampLines?: number;
		onoverflowchange?: (overflowing: boolean) => void;
		collapseToggle?: Snippet;
		/** APIを使わない表示確認などで、訳文を直接描画する。 */
		translatedText?: string;
		/** Markdown として描画しない（ゼンカツの作者の意図など、入力がただのテキスト欄のもの）。 */
		plain?: boolean;
		/** 記事本文の行に置いた画像・リンクカードをその位置に出す（RichText にそのまま渡す）。 */
		images?: PostImage[];
		linkCards?: LinkCardView[];
		/** 記事だけが渡す。折りたたみ中に出す本文画像の上限（FEED-07）。 */
		collapsedMaxImages?: number;
	} = $props();
	let body = $state<HTMLElement>();
	let bodyMaxImages = $derived(collapsed ? collapsedMaxImages : undefined);
	let originalExpanded = $derived(
		postTranslations.originalExpanded(uri, cid, languagePreferences.translationLanguage),
	);
	// プリレンダには navigator が無く翻訳先が en に落ちるので、hydration 前は翻訳状態を出さない。
	let hydrated = $state(false);
	onMount(() => {
		hydrated = true;
	});
	let translationEligible = $derived(
		hydrated &&
			!disabled &&
			languagePreferences.autoTranslate &&
			isTranslationCandidate(
				{ uri, cid, text, langs, facets },
				languagePreferences.translationLanguage,
			),
	);
	let translation = $derived(
		translationEligible
			? postTranslations.entry(uri, cid, languagePreferences.translationLanguage)
			: undefined,
	);
	let translated = $derived(
		translatedText ?? (translation?.status === 'translated' ? translation.text : ''),
	);
	let busy = $derived(
		translatedText === undefined &&
			translationEligible &&
			(!translation || translation.status === 'loading'),
	);
	let englishFallback = $derived(
		translation?.status === 'loading' ? translation.english : undefined,
	);
	let failed = $derived(translation?.status === 'failed');
	// 訳文には原文のバイト位置を使わず、絵文字とメンションだけを訳文の同じ文字列へ当て直す（I18N-05）。
	let translatedFacets = $derived(
		translated ? reapplyTranslationFacets(text, facets, translated) : undefined,
	);
	let englishFallbackFacets = $derived(
		englishFallback
			? englishFallback.original
				? facets
				: reapplyTranslationFacets(text, facets, englishFallback.text)
			: undefined,
	);
	let targetLanguageName = $derived(
		languageName(languagePreferences.translationLanguage, i18n.locale),
	);

	// 内蔵翻訳が失敗した時のフォールバック用に、選択中プロバイダーの外部翻訳URLを組む。
	let fallbackProvider = $derived(languagePreferences.translationProvider);
	let fallbackUrl = $derived.by(() => {
		if (!text.trim()) return '';
		return buildExternalTranslationUrl(fallbackProvider, {
			text,
			from: normalizeSupportedLanguage(langs?.[0]),
			to: languagePreferences.translationLanguage,
		});
	});

	// 翻訳可否やキャッシュ状態の変化はこちらだけで扱い、原文の開閉状態には触れない。
	$effect(() => {
		if (translatedText !== undefined || !translationEligible || translation) return;
		postTranslations.ensure({ uri, cid, text, langs, facets });
	});

	function retry() {
		void postTranslations.retry({ uri, cid, text, langs, facets });
	}

	// 文字数ではなく実際の行数で「続きを読む」の要否を決める。
	// overflow: hidden でも scrollHeight は全文の高さを返すので、
	// 折りたたみ中／展開中どちらでも同じ判定になる。
	$effect(() => {
		const target = body;
		if (!target) {
			onoverflowchange?.(false);
			return;
		}
		void text;
		void translated;
		void englishFallback?.text;
		void images;
		const article = collapsedMaxImages !== undefined;
		// 記事は折りたたんだ状態でしか隠れた量を測れない。開いている間は直前の結果を保つ。
		if (article && !collapsed) return;
		const measure = () => {
			if (article) {
				onoverflowchange?.(
					target.scrollHeight > target.clientHeight + 1 ||
						target.querySelector('[data-hidden-image]') !== null,
				);
				return;
			}
			const style = getComputedStyle(target);
			const lines = clampLines ?? (Number.parseFloat(style.getPropertyValue('--clamp-lines')) || 6);
			const lineHeight =
				Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.75;
			onoverflowchange?.(target.scrollHeight > lineHeight * lines + 1);
		};
		measure();
		if (!('ResizeObserver' in window)) return;
		const observer = new ResizeObserver(measure);
		observer.observe(target);
		return () => observer.disconnect();
	});
</script>

{#snippet body_(value: string, valueFacets?: Facet[], maxImages?: number)}
	{#if plain}<span class="plain">{value}</span>{:else}<RichText
			text={value}
			facets={valueFacets}
			{images}
			{linkCards}
			{maxImages}
		/>{/if}
{/snippet}

<div class="translation" aria-live="polite">
	{#if busy}
		{#if englishFallback}
			<div class="translated">
				<p class="label">{m.translatingTo({ language: targetLanguageName })}</p>
				<div
					class="post-text text"
					class:collapsed
					style={clampLines ? `--clamp-lines: ${clampLines};` : undefined}
					bind:this={body}
				>
					{@render body_(englishFallback.text, englishFallbackFacets, bodyMaxImages)}
				</div>
			</div>
		{:else}
			<p class="status">{m.translatingTo({ language: targetLanguageName })}</p>
		{/if}
	{:else if translated}
		<div class="translated">
			<p class="label">{m.translationLabel()}</p>
			<div
				class="post-text text"
				class:collapsed
				style={clampLines ? `--clamp-lines: ${clampLines};` : undefined}
				bind:this={body}
			>
				{@render body_(translated, translatedFacets, bodyMaxImages)}
			</div>
		</div>
		{#if collapseToggle}{@render collapseToggle()}{/if}
		<button
			class="original-toggle"
			type="button"
			aria-expanded={originalExpanded}
			onclick={() =>
				postTranslations.toggleOriginal(uri, cid, languagePreferences.translationLanguage)}
			><Icon name="language" size={14} />
			<span>{originalExpanded ? m.hideOriginalText() : m.showOriginalText()}</span></button
		>
		{#if originalExpanded}
			<div class="original separated">
				<div class="post-text">{@render body_(text, facets)}</div>
			</div>
		{/if}
	{:else if failed}
		<div class="fallback">
			<p class="status">{m.translationFailed()}</p>
			<div class="fallback-actions">
				<button class="fallback-link" type="button" onclick={retry}>{m.translationRetry()}</button>
				{#if fallbackUrl}<a
						class="fallback-link"
						href={fallbackUrl}
						target="_blank"
						rel="noopener noreferrer"
						>{m.openInExternalTranslator({
							provider: translationProviderName(fallbackProvider),
						})}</a
					>{/if}
			</div>
		</div>
	{/if}
	{#if !translated && !busy}
		<div class="original" class:separated={busy || failed}>
			<div
				class="post-text"
				class:collapsed
				style={clampLines ? `--clamp-lines: ${clampLines};` : undefined}
				bind:this={body}
			>
				{@render body_(text, facets, bodyMaxImages)}
			</div>
		</div>
	{/if}
	{#if collapseToggle && !translated}{@render collapseToggle()}{/if}
</div>

<style>
	.original.separated {
		margin-top: 0.55rem;
		padding-top: 0.55rem;
		border-top: 1px solid var(--line);
	}

	.translation p {
		margin: 0;
	}

	.translation .label,
	.translation .status {
		color: var(--text-muted);
		font-size: 0.75rem;
	}

	.translation .text {
		margin-top: 0.2rem;
		white-space: pre-wrap;
	}

	.plain {
		white-space: pre-line;
	}

	.original-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		margin-top: 0.35rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent-strong);
		font-size: 0.75rem;
	}

	.original-toggle:hover {
		text-decoration: underline;
	}

	.fallback-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 0.2rem;
	}

	.fallback-link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent-strong);
		font-size: 0.75rem;
	}

	.fallback-link:hover {
		text-decoration: underline;
	}

	.original > :last-child {
		margin-top: 0.2rem;
	}
</style>
