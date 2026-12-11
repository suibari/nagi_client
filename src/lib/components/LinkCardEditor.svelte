<script lang="ts">
	import Spinner from '$lib/components/Spinner.svelte';
	import { onDestroy } from 'svelte';
	import { httpUrl, parsePostText } from '$lib/atproto/facets';
	import { articleCardUrls } from '$lib/atproto/markdown';
	import { MAX_POST_LINK_CARDS } from '$lib/atproto/records';
	import type { LinkCardDraft } from '$lib/atproto/records';
	import { APPVIEW_URL, getLinkMetadata, getLinkThumbnail } from '$lib/api/appview';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { loadLinkCardThumbnail } from '$lib/post/link-card-thumbnail';
	import { linkCardAllowed } from '$lib/post/quote-url';
	import { createSortable } from '$lib/dnd/sortable.svelte';
	import Icon from './shell/Icon.svelte';

	let {
		text,
		cards = $bindable(),
		// ユーザーが × で消した URL。下書きに保存して復元時の再取得を防ぐため公開している。
		dismissedUrls = $bindable([]),
		disabled = false,
		// 記事本文。カードは URL だけの行に置いたものだけを作り、本文の行ごとに出せるので
		// 通常投稿の4枚の上限も掛けない（文中の URL はリンクのまま）。
		article = false,
		// 記事の入力欄が URL 行の下にカードを重ねて見せるとき。行に置いたカードは一覧に出さず、
		// 行に置かれていないもの（URL 行を消した後に残ったカードなど）だけを並べる。
		inline = false,
		// 取得中の URL。入力欄に重ねたカードにも「取得中」を出せるよう公開している。
		loading = $bindable([]),
		// 「ニュースとして追加」（NEWS-06）。ニュースにしたカードは引用表示に置き換わるので一覧に出さない。
		newsUrl = undefined,
		newsAllowed = false,
		onaddnews = undefined,
	}: {
		text: string;
		cards: LinkCardDraft[];
		dismissedUrls?: string[];
		disabled?: boolean;
		article?: boolean;
		inline?: boolean;
		loading?: string[];
		newsUrl?: string;
		newsAllowed?: boolean;
		onaddnews?: (uri: string) => void;
	} = $props();
	let urls = $derived(article ? articleCardUrls(text) : parsePostText(text).cardUrls);
	let limit = $derived(article ? Infinity : MAX_POST_LINK_CARDS);
	const previews = new Set<string>();
	const hydrationAttempted = new Set<string>();
	let previousUrls = new Set<string>();
	const resolve = (url: string) => (url.startsWith('/') ? APPVIEW_URL + url : url);

	let placed = $derived(new Set(article && inline ? urls : []));
	const isPlaced = (card: LinkCardDraft) => placed.has(httpUrl(card.uri) ?? card.uri);
	let listed = $derived(cards.filter((card) => !isPlaced(card) && card.uri !== newsUrl));
	let showNewsToggle = $derived(newsAllowed && !newsUrl && Boolean(onaddnews));
	const sortableItems = $derived(listed.map((card) => ({ ...card, id: card.id ?? card.uri })));

	const sortable = createSortable<LinkCardDraft & { id: string }>({
		items: () => sortableItems,
		// 並べ替えるのは一覧に出しているカードだけ。行に置いたカードの位置は本文が決める。
		commit: (next) => (cards = [...cards.filter(isPlaced), ...next]),
		ghostClass: 'attachment-drag-ghost',
		handleSelector: '.attachment-drag-handle',
		announce: (position) => m.postImageMoved({ position }),
		disabled: () => disabled,
	});

	function keydown(event: KeyboardEvent, id: string) {
		if (!sortable.moveByKey(id, event.key)) return;
		event.preventDefault();
		sortable.refocus(id, '.attachment-drag-handle');
	}

	$effect(() => {
		const currentUrls = new Set(urls);
		// 本文から URL 自体が消えたら「消した」記録も忘れる。書き戻しは差分があるときだけ
		// 行う（この effect は dismissedUrls を読むので、無条件の代入はループになる）。
		const kept = dismissedUrls.filter((uri) => !previousUrls.has(uri) || currentUrls.has(uri));
		if (kept.length !== dismissedUrls.length) dismissedUrls = kept;
		// 記事では、カードは URL だけの行の位置に出す。行を消したらカードも外す（残すと入力欄の下の
		// 一覧に移り、記事の末尾に出てしまう）。開いた時点で行に無かった古い記事のカードは、
		// 一度も previousUrls に入らないので残る。
		if (article) {
			const gone = [...previousUrls].filter((uri) => !currentUrls.has(uri));
			const lost = (card: LinkCardDraft) => gone.includes(httpUrl(card.uri) ?? card.uri);
			if (gone.length && cards.some(lost)) cards = cards.filter((card) => !lost(card));
			if (loading.some((uri) => gone.includes(uri)))
				loading = loading.filter((uri) => !gone.includes(uri));
		}
		previousUrls = currentUrls;
		const candidates = urls.filter(
			(uri) =>
				!kept.includes(uri) && !cards.some((card) => card.uri === uri) && !loading.includes(uri),
		);
		if (!candidates.length || cards.length >= limit) return;
		const timer = window.setTimeout(() => {
			for (const uri of candidates) {
				if (cards.length >= limit || dismissedUrls.includes(uri) || !urls.includes(uri)) break;
				void add(uri);
			}
		}, 700);
		return () => window.clearTimeout(timer);
	});

	$effect(() => {
		// AppView下書きはサムネイルBlobを持たない。保存済みタイトル・説明を先に表示したまま、
		// URLから画像を一度だけ再取得する。失敗時も既存テキストは維持する。
		const candidates = cards.filter(
			(card) => !card.previewUrl && !hydrationAttempted.has(card.uri),
		);
		for (const card of candidates) {
			hydrationAttempted.add(card.uri);
			void hydrate(card.uri);
		}
	});

	$effect(() => {
		// 編集時の既存カードは AppView の相対 URL、新規取得分だけが解放対象の Object URL。
		const current = new Set(
			cards.flatMap((card) => (card.previewUrl?.startsWith('blob:') ? [card.previewUrl] : [])),
		);
		for (const preview of previews) {
			if (!current.has(preview)) {
				URL.revokeObjectURL(preview);
				previews.delete(preview);
			}
		}
		for (const preview of current) previews.add(preview);
	});
	onDestroy(() => previews.forEach((preview) => URL.revokeObjectURL(preview)));

	async function add(uri: string) {
		if (cards.some((card) => card.uri === uri) || loading.includes(uri)) return;
		// 他人の Nagi 投稿はカードにしない（POST-07）。判定を待つ間に URL が消えたら何もしない。
		const allowed = linkCardAllowed(uri, $session?.did);
		if (!(allowed === true || (await allowed)) || !urls.includes(uri)) return;
		if (cards.some((card) => card.uri === uri) || cards.length >= limit) return;
		const id =
			typeof crypto !== 'undefined' && crypto.randomUUID
				? crypto.randomUUID()
				: `${uri}-${Date.now()}`;
		cards = [...cards, { id, uri, title: new URL(uri).hostname }];
		hydrationAttempted.add(uri);
		await hydrate(uri);
	}

	async function hydrate(uri: string) {
		if (loading.includes(uri)) return;
		loading = [...loading, uri];
		try {
			let metadata = await getLinkMetadata(uri);
			let thumbnail: Blob | undefined;
			let previewUrl: string | undefined;
			if (metadata.image) {
				try {
					({ thumbnail, previewUrl } = await loadLinkCardThumbnail(uri, metadata.image));
				} catch {
					const fallback = await getLinkMetadata(uri, true).catch(() => undefined);
					if (fallback?.image) {
						try {
							thumbnail = await getLinkThumbnail(fallback.image);
							previewUrl = URL.createObjectURL(thumbnail);
							metadata = fallback;
						} catch {
							// Give up after the Cardyb fallback also fails.
						}
					}
				}
			}
			cards = cards.map((card) =>
				card.uri === uri
					? {
							...card,
							uri,
							title: metadata.title,
							description: metadata.description,
							thumbnail,
							previewUrl,
						}
					: card,
			);
			if (previewUrl && !cards.some((card) => card.previewUrl === previewUrl))
				URL.revokeObjectURL(previewUrl);
		} catch {
			// Keep the hostname fallback so metadata failure never blocks posting.
		} finally {
			loading = loading.filter((item) => item !== uri);
		}
	}

	/** 入力欄に重ねたカードの × からも呼ぶ。 */
	export function remove(uri: string) {
		if (urls.includes(uri) && !dismissedUrls.includes(uri)) dismissedUrls = [...dismissedUrls, uri];
		cards = cards.filter((card) => card.uri !== uri);
		loading = loading.filter((item) => item !== uri);
	}
</script>

{#if listed.length}
	<div class="link-card-editor" use:sortable.container>
		<div class="link-card-previews">
			{#each listed as card, index (card.id ?? card.uri)}
				<article
					class="link-card-preview"
					class:loading={loading.includes(card.uri)}
					class:has-news-toggle={showNewsToggle && !loading.includes(card.uri)}
					class:dragging={sortable.draggingId === (card.id ?? card.uri)}
					class:drop-target={sortable.isDropTarget(card.id ?? card.uri)}
					data-sortable-id={card.id ?? card.uri}
				>
					<button
						class="attachment-drag-handle"
						type="button"
						disabled={disabled || listed.length < 2}
						aria-label={m.postImageReorder({ index: index + 1 })}
						title={m.postImageReorder({ index: index + 1 })}
						onkeydown={(event) => keydown(event, card.id ?? card.uri)}
					>
						<Icon name="drag" size={17} />
					</button>
					{#if card.previewUrl}<img src={resolve(card.previewUrl)} alt="" />{/if}
					<span>
						<strong>{card.title}</strong>
						{#if card.description}<span>{card.description}</span>{/if}
						<small
							>{#if loading.includes(card.uri)}<Spinner
									inline
									size="sm"
									label={m.linkCardLoading()}
								/>{:else}{card.uri}{/if}</small
						>
					</span>
					{#if showNewsToggle && !loading.includes(card.uri)}
						<button
							type="button"
							class="link-card-news"
							{disabled}
							title={m.newsPickToggleHint()}
							onclick={() => onaddnews?.(card.uri)}
						>
							<Icon name="newspaper" size={15} />
							<span>{m.newsPickToggle()}</span>
						</button>
					{/if}
					<button
						type="button"
						class="link-card-remove"
						{disabled}
						aria-label={m.linkCardRemove()}
						title={m.linkCardRemove()}
						onclick={() => remove(card.uri)}>×</button
					>
				</article>
			{/each}
		</div>
		<span class="visually-hidden" aria-live="polite">{sortable.announcement}</span>
	</div>
{/if}
