<script lang="ts">
	import { tagFavorites } from '$lib/tag-favorites/tag-favorites.svelte';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { composerHost, type SeedImage } from '$lib/post/composer-host.svelte';
	import ComposerTargetCard from './ComposerTargetCard.svelte';
	import PostModerationGuard from './PostModerationGuard.svelte';
	import { untrack, type Snippet } from 'svelte';
	import {
		blobRefCid,
		createPost,
		createRadioRecord,
		preparePostDraft,
		updatePost,
		uploadPostAssets,
	} from '$lib/atproto/records';
	import { toPostEditImage, type BlogEditTarget } from '$lib/blog/edit-target';
	import { createdArticleView, savedArticles } from '$lib/blog/saved-articles.svelte';
	import type { PostView, StrongRef } from '$lib/api/types';
	import { hasRadioScope } from '$lib/radio/share';
	import { computeBlobCid } from '$lib/atproto/cid';
	import {
		blobKey,
		fillInlineImageAlts,
		imageMarkdown,
		inlineImageAlts,
		inlineImageState,
		inlineImageUrl,
		pruneInlineImages,
	} from '$lib/blog/inlineImages';
	import { usesPlainTextarea, type ComposerEmbeds } from './composer-embeds';
	import {
		crosspostArticleToBluesky,
		crosspostDraftBlock,
		type CrosspostTarget,
	} from '$lib/crosspost/bluesky';
	import {
		checkCrosspostTarget,
		goneCrossposts,
		ownCrosspost,
		type CrosspostTargetState,
	} from '$lib/crosspost/target.svelte';
	import { crosspostContentWarningBlock } from '$lib/crosspost/content-warning';
	import { getCrosspostEnabled, hasCrosspostScope } from '$lib/crosspost/preferences';
	import { crosspostAfterPost } from '$lib/crosspost/after-post';
	import { quoteLinkUrl } from '$lib/crosspost/quote-link';
	import { m } from '$lib/i18n/i18n.svelte';
	import { processSelectedImage } from '$lib/image-selection';
	import { acknowledgeShare, restoreShare, type SharedContent } from '$lib/share-target/store';
	import type { ShareComposerState } from '$lib/share-target/composer';
	import { MAX_IMAGE_COUNT, type ImageAttachment } from '$lib/images';
	import ImageAttachmentEditor from './ImageAttachmentEditor.svelte';
	import ImageAttachmentPicker from './ImageAttachmentPicker.svelte';
	import VideoAttachmentEditor from './VideoAttachmentEditor.svelte';
	import type { VideoAttachment } from '$lib/video-attachment.svelte';
	import LinkCardEditor from './LinkCardEditor.svelte';
	import type { LinkCardDraft } from '$lib/atproto/records';
	import { session } from '$lib/oauth/session.svelte';
	import { optimisticPosts } from '$lib/feed/optimistic-posts.svelte';
	import { postFollow, postFollowNotice, postPageHref } from '$lib/feed/post-follow.svelte';
	import { ensureRecord } from '$lib/api/appview';
	import ComposerEditor from './ComposerEditor.svelte';
	import { isAppviewOwnedUri } from '$lib/post/appview-uri';
	import ComposerQuoteEditor from './ComposerQuoteEditor.svelte';
	import { QuotePick } from '$lib/post/quote-pick.svelte';
	import { NewsPick } from '$lib/news/news-pick.svelte';
	import ComposerNewsPick from '$lib/news/ComposerNewsPick.svelte';
	import PostScopeDialog from './PostScopeDialog.svelte';
	import { DEFAULT_BSKY_GATES, type BskyGateSettings } from '$lib/bsky/gates';
	import Icon from './shell/Icon.svelte';
	import type { EmojiSelection, MentionSelection } from '$lib/atproto/facets';
	import {
		drafts,
		DraftStorageError,
		type ComposerSnapshot,
		type DraftSaveTarget,
	} from '$lib/drafts/drafts.svelte';
	import DraftListDialog from './DraftListDialog.svelte';
	import { draftContentKey } from '$lib/drafts/content';
	import { privateStorage } from '$lib/private-space/state.svelte';
	import { articleCardUrls, extractTitle, IMAGE_LINE } from '$lib/atproto/markdown';
	import { httpUrl } from '$lib/atproto/facets';
	import { hasStandardSiteScope } from '$lib/standardsite/preferences';
	import { grantedOptIns, hasListSpaceScope } from '$lib/optin/scope-optin';
	import { createListPost } from '$lib/list-space/pds';
	import { listThreadOwner } from '$lib/list-space/records';
	import { probeSpaceSupport, type PdsSpaceSupport } from '$lib/private-space/pds';
	import { signIn } from '$lib/oauth/session.svelte';
	import { DOCUMENT, NAGI_PUBLIC_ORIGIN } from '$lib/standardsite/types';
	import {
		publishStandardSiteDocument,
		updateStandardSiteDocument,
		tagsFromFacets,
		usableAsCoverImage,
	} from '$lib/standardsite/document';
	import { getPublicationRef } from '$lib/standardsite/publication';
	import ComposerArticleMeta from './ComposerArticleMeta.svelte';
	import { isPlainPostMode, isWideComposer, type ComposerMode } from '$lib/post/composer-mode';
	import { hasContentWarning, validContentWarningSyntax } from '$lib/atproto/contentWarning';
	import { postSubmissionErrorMessage } from '$lib/post/submission-error';
	import { postSilentFlags } from '$lib/post/silent-flags';
	import { replyGatePreference } from '$lib/post/reply-gate-preference.svelte';
	import {
		restorePostScope,
		scopeAfterExternalEligibility,
		scopeAfterListEligibility,
		scopeForPublicReply,
		setLastPostScope,
		type PostScope,
	} from '$lib/post/scope';
	let {
		onposted,
		onsendingchange,
		ontextinput,
		oncompositionchange,
		defaultScope = 'feed',
		mode = 'simple',
		publishingPreferencesVersion = 0,
		text = $bindable(''),
		submittable = $bindable(false),
		dirty = $bindable(false),
		unsavedImages = $bindable(false),
		editTarget,
		aside,
	}: {
		onposted: (uri: string) => void | Promise<void>;
		onsendingchange?: (sending: boolean) => void;
		ontextinput?: (event: InputEvent) => void;
		oncompositionchange?: (composing: boolean) => void;
		defaultScope?: PostScope;
		mode?: ComposerMode;
		publishingPreferencesVersion?: number;
		/** ポストおたすけが書きかけを読むためだけに外へ出す。 */
		text?: string;
		/** モーダルヘッダーなど、コンポーザ外の送信ボタンへ状態を渡す。 */
		submittable?: boolean;
		/** 未保存の変更があるか。執筆ページの離脱確認に使う（BLOG-07）。 */
		dirty?: boolean;
		unsavedImages?: boolean;
		/** ブログの既存記事を編集するとき。マウント時の値だけを初期値に使う。 */
		editTarget?: BlogEditTarget;
		/** ブログの記事メタ欄の下に置くもの（執筆ページのおたすけ）。 */
		aside?: Snippet;
	} = $props();
	const editing = untrack(() => (mode === 'blog' ? editTarget : undefined));
	/*
		返信・引用の文脈はポストモーダルのもの。ブログは執筆ページの別インスタンスなので、
		ポストモーダル側で返信先を選んでもブログの書きかけに混ざらないよう見ない。
	*/
	const replyTarget = $derived(mode === 'blog' ? undefined : composerHost.replyTarget);
	const quoteTarget = $derived(mode === 'blog' ? undefined : composerHost.quoteTarget);
	let busy = $state(false);
	let error = $state('');
	let warning = $state('');
	let attachments = $state<ImageAttachment[]>(editing ? [...editing.images] : []);
	// 動画は1本まで、画像と併用できる。添付した時点で送信と変換が始まる。
	let video = $state<VideoAttachment>();
	let linkCards = $state<LinkCardDraft[]>(editing ? [...editing.linkCards] : []);
	let mentions = $state<MentionSelection[]>(editing ? [...editing.mentions] : []);
	let emojis = $state<EmojiSelection[]>(editing ? [...editing.emojis] : []);
	if (editing) text = editing.text;
	// defaultScope はこの Composer インスタンスの初期値。ユーザー操作後は追従させない。
	let scope = $state<PostScope>(untrack(() => restorePostScope(defaultScope)));
	let scopeDialogOpen = $state(false);
	/** Bluesky のコピーの返信できる人と引用の可否（BSKY-12）。投稿範囲の画面で選ぶ。 */
	let bskyGates = $state<BskyGateSettings>({ ...DEFAULT_BSKY_GATES });
	let dismissedUrls = $state<string[]>([]);
	// Nagi のスレッドURLを貼ったときだけ引き取る引用スロット。本文には URL を入れない。
	const quotePick = new QuotePick();
	// リンクカードを「ニュースとして追加」して引用にする（NEWS-06〜08）。
	const newsPick = new NewsPick();
	let draftListOpen = $state(false);
	let draftError = $state('');
	let draftSaveStatus = $state<'idle' | 'saving' | 'saved'>('idle');
	let activeDraftTarget = $state<DraftSaveTarget>();
	let lastSavedDraftKey = $state('');
	let lastAttemptedDraftKey = $state('');
	let pendingRestoreId = $state<string | null>(null);
	let loadedDid = $state<string | undefined>(undefined);
	let crosspostReady = $state(false);
	/** Nagi で返信できる人（POST-10）。3行日記と同じ選択を使い、前回の値を引き継ぐ。 */
	const replyGate = $derived(replyGatePreference.value);
	let silentReply = $state(false);
	let selfLabels = $state<string[]>([]);
	/**
	 * 添付した画像・動画をまとめてぼかすか。CWメニューの1項目で切り替える。
	 * レコードは従来どおり画像・動画ごとの contentWarning なので、下の $effect で全件へ揃える。
	 */
	let mediaWarning = $state(false);
	let publishingLoadVersion = 0;
	let draftSaveInFlight = false;
	let draftSaveTask: Promise<boolean> | undefined;
	let pendingAutoSave = false;
	// こっそりでは画像ピッカー自体をマウントしないので、バインドが付いたり外れたりする。
	let imageProcessing = $state(false);
	let imagePicker = $state<{ handlePaste: (event: ClipboardEvent) => void }>();
	let composerEditor = $state<{
		insertBlock: (text: string) => void;
		insertAtCaret: (text: string) => void;
	}>();
	/**
	 * ブログ本文に差し込んだ画像の CID（添付の id ごと）。本文の URL に CID が要るが、
	 * アップロードは投稿時なので手元で計算しておき、投稿時に PDS の値と照合する。
	 */
	let inlineCids = $state<Record<string, string>>(
		Object.fromEntries(
			(editing?.images ?? []).flatMap((image) =>
				image.existing ? [[image.id, image.existing.cid]] : [],
			),
		),
	);
	// 編集で読み込んだ画像は本文に行があるので、「足した画像」として差し込み直さない。
	let seenAttachmentIds = new Set<string>(editing?.images.map((image) => image.id));
	// ブログでは、ピッカーで足した画像をキャレット位置へ `![](url)` として差し込む。
	// 外した画像は本文の行も消す（行だけ残ると、投稿時に参照先の無い画像になる）。
	$effect(() => {
		const current = attachments;
		const ids = new Set(current.map((image) => image.id));
		const did = $session?.did;
		for (const id of seenAttachmentIds) {
			if (ids.has(id) || !inlineCids[id] || !did) continue;
			const url = inlineImageUrl(did, inlineCids[id]);
			text = untrack(() => text)
				.split('\n')
				.filter((line) => !(IMAGE_LINE.exec(line)?.[2] === url))
				.join('\n');
			const { [id]: _removed, ...rest } = inlineCids;
			inlineCids = rest;
		}
		const added = current.filter((image) => !seenAttachmentIds.has(image.id));
		seenAttachmentIds = ids;
		if (!untrack(() => blog) || !did) return;
		for (const image of added) {
			if (image.header) continue;
			void computeBlobCid(image.blob).then((cid) => {
				// 計算中に外された画像は差し込まない。
				if (!attachments.some((item) => item.id === image.id)) return;
				inlineCids = { ...inlineCids, [image.id]: cid };
				composerEditor?.insertBlock(imageMarkdown(image.alt, inlineImageUrl(did, cid)));
			});
		}
	});

	let empty = $derived(!text.trim() && !attachments.length && !video && !linkCards.length);
	/** 動画の変換が終わるまでは投稿させない（blob がまだ無い）。 */
	const videoPending = $derived(Boolean(video && !video.ready));
	let articleTitle = $state(editing?.title ?? '');
	let articleTags = $state<string[]>(editing ? [...editing.tags] : []);
	// 非公開データの保存先が自分の PDS の人は、下書きに画像とリンクカードのサムネイルを保存できる
	// （POST-13）。space のレコードが blob を参照できるため。
	const spaceStorage = $derived(privateStorage.isSpace($session?.did));
	let draftSaveable = $derived(
		Boolean(
			text.trim() ||
			(spaceStorage && attachments.length > 0) ||
			linkCards.length ||
			quotePick.ref ||
			(mode === 'blog' && (articleTitle.trim() || articleTags.length)),
		),
	);
	let draftKey = $derived(
		draftContentKey({
			text,
			mentions,
			emojis: emojis.map(({ start, end, emoji }) => ({ start, end, uri: emoji.uri })),
			linkCards,
			dismissedUrls,
			quoteUri: quotePick.ref?.uri,
			...(mode === 'blog' ? { articleTitle, articleTags } : {}),
			...(spaceStorage ? { images: draftImages() } : {}),
		}),
	);
	/**
	 * ブログでは、URL だけの行に置いたリンクカードと本文の画像を入力欄の中（行の下）に見せる。
	 * Android の素の textarea では重ねられないので、従来どおり入力欄の下の一覧に出す。
	 */
	const inlineEmbeds = $derived(mode === 'blog' && !usesPlainTextarea());
	let linkCardEditor = $state<{ remove: (uri: string) => void }>();
	let linkCardLoading = $state<string[]>([]);
	const removeInlineCard = (uri: string) => linkCardEditor?.remove(uri);
	let editorEmbeds = $derived.by((): ComposerEmbeds | undefined => {
		if (!inlineEmbeds) return undefined;
		const did = $session?.did;
		const images: Record<string, string> = {};
		if (did)
			for (const image of attachments) {
				const cid = inlineCids[image.id];
				const key = cid && blobKey(inlineImageUrl(did, cid));
				if (key) images[key] = image.previewUrl;
			}
		return {
			cards: linkCards.map(({ uri, title, description, previewUrl }) => ({
				uri,
				title,
				description,
				previewUrl,
				loading: linkCardLoading.includes(uri),
			})),
			images,
			disabled: busy,
			onremovecard: removeInlineCard,
		};
	});
	/**
	 * 本文の画像行と添付の対応。入力欄の中に出した画像は下の一覧に出さず、alt も本文の
	 * `![alt](url)`（入力欄の「ALT」で直す）に合わせる。行を消した画像は投稿しない
	 * （inlineImageState 参照）。添付は残すので、元に戻すで行が戻れば画像も戻る。
	 */
	const attachmentKey = (image: ImageAttachment) => {
		const did = $session?.did;
		const cid = inlineCids[image.id];
		return did && cid ? blobKey(inlineImageUrl(did, cid)) : undefined;
	};
	let placedImages = $derived(inlineImageAlts(text));
	let seenImageKeys = $state<string[]>([]);
	// 今の本文の行も数えて、行に置いた直後に一瞬だけ一覧へ出ることがないようにする。
	let seenImages = $derived(new Set([...seenImageKeys, ...placedImages.keys()]));
	const imageState = (image: ImageAttachment) =>
		inlineEmbeds ? inlineImageState(attachmentKey(image), placedImages, seenImages) : 'listed';
	let hiddenAttachmentIds = $derived(
		new Set(attachments.filter((image) => imageState(image) !== 'listed').map((image) => image.id)),
	);
	$effect(() => {
		if (!inlineEmbeds) return;
		const seen = untrack(() => seenImageKeys);
		const fresh = [...placedImages.keys()].filter((key) => !seen.includes(key));
		if (fresh.length) seenImageKeys = [...seen, ...fresh];
		const current = untrack(() => attachments);
		// 初めて本文に見えた画像は、添付にだけある alt を先に本文の行へ移す（消さないため）。
		if (fresh.length) {
			const moved = new Map<string, string>();
			for (const image of current) {
				const key = attachmentKey(image);
				if (key && fresh.includes(key) && image.alt) moved.set(key, image.alt);
			}
			const source = untrack(() => text);
			const filled = moved.size ? fillInlineImageAlts(source, moved) : source;
			if (filled !== source) {
				text = filled;
				return;
			}
		}
		const alts = placedImages;
		const next = current.map((image) => {
			const key = attachmentKey(image);
			const alt = key ? alts.get(key) : undefined;
			return alt === undefined || alt === image.alt ? image : { ...image, alt };
		});
		if (next.some((image, index) => image !== current[index])) attachments = next;
	});
	// 入力欄の中に出しているカードは、下の一覧の有無に数えない。
	let listedLinkCards = $derived.by(() => {
		if (!inlineEmbeds) return linkCards;
		const placed = new Set(articleCardUrls(text));
		return linkCards.filter((card) => !placed.has(httpUrl(card.uri) ?? card.uri));
	});
	let hasEmbeds = $derived(
		Boolean(
			attachments.filter(
				(image) => !(mode === 'blog' && image.header) && !hiddenAttachmentIds.has(image.id),
			).length ||
			video ||
			listedLinkCards.length ||
			quotePick.pending ||
			quotePick.post ||
			quotePick.error ||
			newsPick.active ||
			newsPick.error,
		),
	);
	/** 編集で比べる中身。並べ替え・alt・ヘッダーの付け替えも変更として数える。 */
	const editSnapshot = (value: {
		text: string;
		title: string;
		tags: string[];
		images: ImageAttachment[];
		cards: LinkCardDraft[];
	}) =>
		JSON.stringify([
			value.text,
			value.title.trim(),
			value.tags,
			value.images.map((image) => [image.id, image.alt, Boolean(image.header)]),
			value.cards.map((card) => card.uri),
		]);
	const initialEditSnapshot = editing
		? editSnapshot({
				text: editing.text,
				title: editing.title,
				tags: editing.tags,
				images: editing.images,
				cards: editing.linkCards,
			})
		: '';
	/** 保存が済んだ。記事ページへ移る間に離脱確認を出さない。 */
	let saved = $state(false);
	$effect(() => {
		unsavedImages = !editing && attachments.length > 0 && !spaceStorage;
		dirty =
			!saved &&
			(editing
				? editSnapshot({
						text,
						title: articleTitle,
						tags: articleTags,
						images: attachments,
						cards: linkCards,
					}) !== initialEditSnapshot
				: unsavedImages || (draftSaveable && draftKey !== lastSavedDraftKey));
	});
	$effect(() => {
		submittable =
			!busy &&
			!imageProcessing &&
			!empty &&
			!videoPending &&
			(blog || graphemes <= 3000) &&
			!articleTitleMissing &&
			contentWarningValid &&
			articleReady &&
			!articleBlockedReason &&
			!kossoriReplyBlockedReason &&
			!radioScopeBlocked &&
			!newsPick.pending &&
			!listBlockedReason &&
			!(listScope && listScopeGranted !== true) &&
			!(scope === 'external' && !externalEligible);
	});

	// --- 外部への同時投稿 ---------------------------------------------------------
	// Bluesky クロスポストは投稿範囲ゲージの3段階目（既定は OFF）。
	// standard.site への記事公開は「どこまで届けるか」ではなく「何を書くか」なので、
	// ゲージではなくブログの執筆ページが担う。
	let standardSiteReady = $state(false);
	let publishingReadinessLoaded = $state(false);
	let reauthorizingArticle = $state(false);
	const kossori = $derived(scope === 'kossori');
	const listScope = $derived(scope === 'list');
	/** 画像・動画・リンクカード・引用を持てない範囲（こっそりと、画像配信が未対応のリスト）。 */
	const medialess = $derived(kossori || listScope);
	const blog = $derived(mode === 'blog');
	/** リンクカードを「ニュースとして追加」できるか（NEWS-06）。 */
	const newsAllowed = $derived(
		Boolean($session) && isPlainPostMode(mode) && !medialess && !quoteTarget && !quotePick.active,
	);
	$effect(() => {
		const url = newsPick.url;
		if (!url) return;
		if (!newsAllowed || !linkCards.some((card) => card.uri === url))
			untrack(() => newsPick.disable());
	});
	// こっそりは画像とリンクカードを持てない。blob は参照レコードのある PDS でしか
	// 保持されず、こっそり投稿にはその参照レコードが無いので、いずれ壊れた画像になる。
	// 切り替えた時点で添付を落とす（そのまま投稿できてしまうと黙って消える）。
	$effect(() => {
		if (!medialess) return;
		if (attachments.length) attachments = [];
		if (video) video = undefined;
		if (linkCards.length) linkCards = [];
	});
	// ブログは standard.site の document になり、動画を載せる場所が無い。
	$effect(() => {
		if (blog && video) video = undefined;
	});
	const hasMedia = $derived(Boolean(attachments.length || video));
	// 後から足した画像・動画にも同じ設定を効かせる。添付が無くなったら設定も戻す。
	$effect(() => {
		if (!hasMedia) {
			if (mediaWarning) mediaWarning = false;
			return;
		}
		const flag = mediaWarning;
		if (attachments.some((image) => Boolean(image.contentWarning) !== flag))
			attachments = attachments.map((image) => ({ ...image, contentWarning: flag || undefined }));
		if (video && video.contentWarning !== flag) video.contentWarning = flag;
	});
	const hasContentWarningSetting = $derived(
		hasContentWarning(text) ||
			attachments.some((image) => image.contentWarning) ||
			Boolean(video?.contentWarning),
	);
	const contentWarningValid = $derived(validContentWarningSyntax(text));
	/**
	 * CW が Bluesky への投稿を止めるか。画像のぼかしは、Bluesky でもぼかされるラベルが
	 * 付いていれば通す（判定は crosspost/content-warning.ts の1か所）。
	 */
	const crosspostCwBlock = $derived(
		crosspostContentWarningBlock({
			text,
			mediaWarning:
				attachments.some((image) => image.contentWarning) || Boolean(video?.contentWarning),
			labels: selfLabels,
		}),
	);
	/** 返信・引用の相手と、Bluesky で続けられる自分のコピー（BSKY-04）。 */
	const quoting = $derived(quotePick.active || Boolean(quoteTarget));
	const hasThreadTarget = $derived(quoting || Boolean(replyTarget));
	const crosspostTargetPost = $derived(replyTarget?.post ?? quoteTarget?.post ?? quotePick.post);
	/** ニュースの引用は送信時に作るので、Bluesky では送信後にニュースページのリンクで出す。 */
	const newsQuoting = $derived(newsPick.active);
	const crosspostTargetRef = $derived(
		hasThreadTarget && !((quoting || newsQuoting) && replyTarget)
			? ownCrosspost(crosspostTargetPost, $session?.did)
			: undefined,
	);
	/** コピーがまだ Bluesky にあるか。消えていたら同時投稿を止める（孤立した返信を作らない）。 */
	let crosspostTargetState = $state<CrosspostTargetState>('checking');
	$effect(() => {
		// 同じ返信先でも、モーダルを開き直したらコピーを確かめ直す。
		publishingPreferencesVersion;
		const quote = quoting;
		const post = crosspostTargetPost;
		const ref = crosspostTargetRef;
		if (!post || !ref || !crosspostReady) return;
		crosspostTargetState = 'checking';
		let cancelled = false;
		void checkCrosspostTarget(post.uri, ref, quote ? 'quote' : 'reply').then((state) => {
			if (!cancelled) crosspostTargetState = state;
		});
		return () => {
			cancelled = true;
		};
	});
	/** コピーの無い引用先を Bluesky でリンクとして出す URL（BSKY-05）。こっそり等は undefined。 */
	const quoteLink = $derived(
		quoting && !replyTarget
			? quoteLinkUrl(quoteTarget ?? (quotePick.post ? { post: quotePick.post } : {}))
			: undefined,
	);
	/** 引用をコピーの引用として出せるか。確かめられなかったときはリンクに切り替える。 */
	const quoteCopyUsable = $derived(Boolean(crosspostTargetRef) && crosspostTargetState === 'ok');
	/**
	 * Bluesky にも出せる条件（BSKY-04）。
	 *
	 * 返信は、自分のクロスポスト済みの投稿に続けるときだけ外へ出せる（孤立した返信を作らない）。
	 * 引用は、コピーがあればコピーの引用、無ければ引用先のリンクとして出す。コピーを確かめている間は待つ。
	 * 記事化は引用・返信では別に止める（articleBlockedReason）。CW 付きの記事も同じ。
	 */
	const externalEligible = $derived(
		crosspostReady &&
			!crosspostCwBlock &&
			(!hasThreadTarget ||
				(replyTarget
					? Boolean(crosspostTargetRef) && crosspostTargetState === 'ok'
					: Boolean(quoteLink) && !(crosspostTargetRef && crosspostTargetState === 'checking'))),
	);
	const externalDisabledReason = $derived(
		!crosspostReady
			? m.postScopeExternalUnavailable()
			: crosspostCwBlock === 'text'
				? m.crosspostDisabledTextWarning()
				: crosspostCwBlock === 'media'
					? m.crosspostDisabledMediaWarning()
					: !hasThreadTarget
						? ''
						: (quoting || newsQuoting) && replyTarget
							? m.crosspostReplyWithQuote()
							: !replyTarget
								? quotePick.pending
									? m.crosspostTargetChecking()
									: !quoteLink
										? m.crosspostQuoteUnavailable()
										: crosspostTargetRef && crosspostTargetState === 'checking'
											? m.crosspostTargetChecking()
											: ''
								: crosspostTargetPost && goneCrossposts.has(crosspostTargetPost.uri)
									? m.crosspostTargetGone()
									: !crosspostTargetRef
										? m.crosspostTargetNotOwn()
										: crosspostTargetState === 'checking'
											? m.crosspostTargetChecking()
											: crosspostTargetState === 'gone'
												? m.crosspostTargetGone()
												: crosspostTargetState === 'failed'
													? m.crosspostTargetCheckFailed()
													: '',
	);
	/**
	 * 本文先頭の「# 見出し」はタイトルそのもの。タイトルの真実源は常に本文側に置き、
	 * 入力欄は「まだ本文に見出しが無いときの書き口」として使う。
	 * すでに見出しがある本文では、その文字列を読み取り専用で映すだけにする
	 * （2箇所で別々に編集できると、どちらが記事のタイトルか決まらなくなる）。
	 */
	const headingTitle = $derived(blog ? extractTitle(text.trim()) : undefined);
	const articleTitleMissing = $derived(blog && !(headingTitle ?? articleTitle).trim());
	/** 送信時に本文の先頭へ差し込む見出し行。本文が既に見出しで始まるなら不要。 */
	const articleHeading = $derived(
		blog && !headingTitle && articleTitle.trim() ? `# ${articleTitle.trim()}\n\n` : '',
	);
	/** ブログとして出す準備が整っているか。権限が無い間は投稿させない。 */
	const articleReady = $derived(!blog || standardSiteReady);
	/**
	 * ブログにできない投稿をブログタブのまま出そうとしている理由。
	 *
	 * document は公開レコードとして外から読まれるので、Nagi の共有TLに出さない投稿
	 * （こっそり）、外部コピーを作らない投稿（CW）、本文に現れない参照を
	 * 持つ投稿（引用）は記事にできない（standardsite/preferences.ts の
	 * isArticleCandidate と同じ線引き）。
	 *
	 * 以前はこれらを黙って「記事にしない」で済ませていたが、ブログタブを選んだままでも
	 * 投稿が通ってしまい、記事が作られないことがユーザーから見えなかった。理由を出して
	 * 送信を止める。
	 */
	const articleBlockedReason = $derived(
		!blog
			? ''
			: kossori
				? m.postScopeKossoriArticle()
				: listScope
					? m.postScopeListArticle()
					: hasContentWarningSetting
						? m.articleContentWarningDisabled()
						: quotePick.active || quoteTarget || replyTarget
							? m.articleQuoteDisabled()
							: '',
	);
	/** ブログとして standard.site に出す投稿か。記事フラグと公開の判定はこれ1本。 */
	const publishesArticle = $derived(blog && !articleBlockedReason);
	// 通常投稿の上限判定と、ブログの現在文字数表示に使う。
	let graphemes = $derived(
		[...new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(articleHeading + text)]
			.length,
	);
	/**
	 * こっそりスレッドへの返信か。
	 *
	 * こっそりは「共有TLに出すか」ではなく「PDS と AppView のどちらに保存するか」を
	 * 決める設定なので、スレッドの途中で切り替えられない。ここで固定しないと、
	 * こっそりスレッドへの返信だけが PDS の公開レコードとして書き出されてしまう。
	 *
	 * 判定はスレッドルートの URI（AppView 発行なら必ずこっそり）。移行前のこっそり投稿は
	 * URI から分からないので、直接の返信のときに post.kossori で補う。
	 */
	const kossoriThread = $derived.by(() => {
		const target = replyTarget;
		if (!target) return false;
		return isAppviewOwnedUri(target.root.uri) || Boolean(target.post.kossori);
	});
	$effect(() => {
		if (kossoriThread && scope !== 'kossori') scope = 'kossori';
	});
	/** リスト限定スレッドへの返信か。範囲はルートを引き継ぎ、変えられない（POST-15）。 */
	const listThread = $derived(Boolean(listThreadOwner(replyTarget?.root.uri)));
	$effect(() => {
		if (listThread && scope !== 'list') scope = 'list';
	});
	/** 本人の PDS が Spaces に対応しているか（POST-14）。確かめている間は 'checking'。 */
	let listSupport = $state<PdsSpaceSupport | 'checking'>('checking');
	/** リスト限定の space の権限（AUTH-14）。確かめている間は undefined。 */
	let listScopeGranted = $state<boolean | undefined>(undefined);
	let reauthorizingList = $state(false);
	$effect(() => {
		const current = $session;
		listSupport = 'checking';
		listScopeGranted = undefined;
		if (!current) return;
		let cancelled = false;
		void probeSpaceSupport(current).then((support) => {
			if (!cancelled) listSupport = support;
		});
		void hasListSpaceScope().then((granted) => {
			if (!cancelled) listScopeGranted = granted;
		});
		return () => {
			cancelled = true;
		};
	});
	const listDisabledReason = $derived(
		blog
			? m.postScopeListArticle()
			: listSupport === 'checking'
				? m.postScopeListChecking()
				: listSupport !== 'supported'
					? listThread
						? m.listReplyUnsupported()
						: m.postScopeListUnsupported()
					: '',
	);
	// 前回の「リスト」が使えないと確定したら、こっそりへ狭める（POST-01）。
	$effect(() => {
		if (listThread) return;
		const next = scopeAfterListEligibility(scope, listSupport !== 'checking', !listDisabledReason);
		if (next !== scope) untrack(() => (scope = next));
	});
	const listBlockedReason = $derived(
		!listScope
			? ''
			: listDisabledReason ||
					(quoteTarget || quotePick.ref || quotePick.active ? m.postScopeListMedia() : ''),
	);
	async function authorizeList() {
		if (!$session || reauthorizingList) return;
		reauthorizingList = true;
		try {
			await signIn($session.did, {
				...(await grantedOptIns()),
				listSpace: true,
				refreshPermissions: true,
			});
		} finally {
			reauthorizingList = false;
		}
	}
	const LIST_NOTICE_KEY = (did: string) => `nagi-list-first-notice:${did}`;
	let listNoticeOpen = $state(false);
	const listNoticeSeen = (did: string) => {
		try {
			return localStorage.getItem(LIST_NOTICE_KEY(did)) === 'true';
		} catch {
			return false;
		}
	};
	function confirmListNotice() {
		if ($session) {
			try {
				localStorage.setItem(LIST_NOTICE_KEY($session.did), 'true');
			} catch {
				// 保存できなければ次も案内する。
			}
		}
		listNoticeOpen = false;
		void submit();
	}
	const replyToBot = $derived(replyTarget?.post.isBot === true);
	// サイレントリプライは返信の相手ごとに決める。返信先が変わったらOFFへ戻す。
	$effect(() => {
		void replyTarget?.post.uri;
		untrack(() => (silentReply = false));
	});
	/**
	 * こっそりではないスレッドへの返信か。AppView はこっそりスレッドの外にこっそり投稿を
	 * 置かせない（createKossoriPost が 400 "Reply root is not a kossori post" を返す）。
	 *
	 * 前回値や画面既定でこっそりが選ばれたまま公開投稿へ返信すると、送信してから
	 * 「通信状態を確認」と出て失敗していた。返信先が付いた時点でまだ何も書いていなければ
	 * フィードへ切り替え、書きかけなら黙って公開範囲を広げず送信を止めて理由を出す。
	 */
	const publicReply = $derived(Boolean(replyTarget) && !kossoriThread && !listThread);
	$effect(() => {
		if (!publicReply) return;
		untrack(() => {
			const next = scopeForPublicReply(scope, !empty);
			if (next !== scope) scope = next;
		});
	});
	const kossoriReplyBlockedReason = $derived(
		kossori && publicReply
			? m.postScopeKossoriPublicReply()
			: listScope && publicReply
				? m.postScopeListPublicReply()
				: '',
	);
	// ブログは公開レコードとして外から読まれるので、こっそりにはできない
	// （standardsite/preferences.ts の isArticleCandidate と同じ線引き）。
	$effect(() => {
		if (blog && scope === 'kossori') scope = 'feed';
	});
	// 外部に出せない状態に変わったら黙って1段階狭める（意図せぬ公開を作らない）。
	// OAuth scope の再確認中は前回値を保持し、利用不能だと確定してからだけ狭める。
	$effect(() => {
		// 返信先のコピーを確かめている間は、前回の「Blueskyにも」を保ったまま待つ。
		const next = scopeAfterExternalEligibility(
			scope,
			publishingReadinessLoaded && !(crosspostTargetRef && crosspostTargetState === 'checking'),
			externalEligible,
		);
		if (next !== scope) scope = next;
	});

	$effect(() => {
		const did = $session?.did;
		if (did === loadedDid) return;
		loadedDid = did;
		activeDraftTarget = undefined;
		lastSavedDraftKey = '';
		lastAttemptedDraftKey = '';
		draftSaveStatus = 'idle';
		pendingRestoreId = null;
		void drafts.load(did);
	});

	$effect(() => {
		const key = draftKey;
		const did = $session?.did;
		if (
			editing ||
			!isWideComposer(mode) ||
			!did ||
			(mode === 'blog' ? !draftSaveable : !text.trim()) ||
			key === lastSavedDraftKey ||
			key === lastAttemptedDraftKey
		) {
			if (draftSaveStatus !== 'saving')
				draftSaveStatus = key === lastSavedDraftKey && Boolean(key) ? 'saved' : 'idle';
			return;
		}
		if (draftSaveStatus !== 'saving') draftSaveStatus = 'idle';
		const timer = setTimeout(() => void startDraftSave(key, draftSnapshot()), 1500);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		const did = $session?.did;
		const preferencesVersion = publishingPreferencesVersion;
		const loadVersion = ++publishingLoadVersion;
		crosspostReady = false;
		standardSiteReady = false;
		publishingReadinessLoaded = false;
		void Promise.all([
			did && getCrosspostEnabled() ? hasCrosspostScope().catch(() => false) : false,
			did ? hasStandardSiteScope().catch(() => false) : false,
		]).then(([crosspostGranted, standardSiteGranted]) => {
			if (
				$session?.did !== did ||
				publishingPreferencesVersion !== preferencesVersion ||
				publishingLoadVersion !== loadVersion
			)
				return;
			crosspostReady = crosspostGranted;
			standardSiteReady = standardSiteGranted;
			publishingReadinessLoaded = true;
		});
	});

	function clearComposer() {
		text = '';
		bskyGates = { ...DEFAULT_BSKY_GATES };
		attachments = [];
		video = undefined;
		linkCards = [];
		mentions = [];
		emojis = [];
		dismissedUrls = [];
		quotePick.clear();
		newsPick.clear();
		if (mode !== 'blog') composerHost.clearAllTargets();
		scope = restorePostScope(defaultScope);
		articleTitle = '';
		articleTags = [];
		silentReply = false;
		selfLabels = [];
		mediaWarning = false;
		activeDraftTarget = undefined;
		lastSavedDraftKey = '';
		lastAttemptedDraftKey = '';
		draftSaveStatus = 'idle';
	}

	/** 保存済みかの判定に使う、下書きの画像の内容（ALT と CW）。 */
	function draftImages() {
		return attachments.map((image) => ({
			alt: image.alt,
			contentWarning: mediaWarning || Boolean(image.contentWarning),
		}));
	}

	function draftSnapshot(): ComposerSnapshot {
		return {
			...(blog ? { articleTitle, articleTags: [...articleTags] } : {}),
			text,
			// 画像は保存先が自分の PDS の人だけ下書きに含める（POST-13）。AppView の下書きは blob を持てない。
			attachments: spaceStorage
				? attachments.map((image) => ({
						...image,
						...(mediaWarning ? { contentWarning: true } : {}),
					}))
				: [],
			linkCards,
			mentions,
			emojis,
			dismissedUrls,
			quoteUri: quotePick.ref?.uri,
		};
	}

	async function persistDraft(key: string, snapshot: ComposerSnapshot): Promise<boolean> {
		const currentSession = $session;
		if (!currentSession || busy || !draftSaveable) return false;
		if (draftSaveInFlight) {
			pendingAutoSave = true;
			return false;
		}
		draftSaveInFlight = true;
		lastAttemptedDraftKey = key;
		draftSaveStatus = 'saving';
		draftError = '';
		try {
			const saved = await drafts.save(currentSession.did, snapshot, activeDraftTarget);
			if ($session !== currentSession) return false;
			activeDraftTarget = { id: saved.id, createdAt: saved.createdAt };
			lastSavedDraftKey = draftContentKey(saved);
			const retained = lastSavedDraftKey === key;
			draftSaveStatus = draftKey === lastSavedDraftKey ? 'saved' : 'idle';
			if (!retained) draftError = m.draftSaveFailed();
			return retained;
		} catch (e) {
			if ($session !== currentSession) return false;
			draftSaveStatus = 'idle';
			draftError =
				e instanceof DraftStorageError && e.code === 'limit'
					? m.draftLimitReached({ max: 30 })
					: e instanceof DraftStorageError && e.code === 'images'
						? m.draftImagesUnsupported()
						: m.draftSaveFailed();
			return false;
		} finally {
			draftSaveInFlight = false;
			if (pendingAutoSave) {
				pendingAutoSave = false;
				if (
					isWideComposer(mode) &&
					(mode === 'blog' ? draftSaveable : Boolean(text.trim())) &&
					draftKey !== lastSavedDraftKey &&
					draftKey !== lastAttemptedDraftKey
				)
					void startDraftSave(draftKey, draftSnapshot());
			}
		}
	}

	function startDraftSave(key: string, snapshot: ComposerSnapshot): Promise<boolean> {
		if (draftSaveInFlight) {
			pendingAutoSave = true;
			return draftSaveTask ?? Promise.resolve(false);
		}
		const task = persistDraft(key, snapshot);
		draftSaveTask = task;
		void task.finally(() => {
			if (draftSaveTask === task) draftSaveTask = undefined;
		});
		return task;
	}

	async function finishDraftSaves() {
		while (draftSaveTask) {
			const task = draftSaveTask;
			await task.catch(() => false);
			if (draftSaveTask === task) break;
		}
	}

	async function saveDraft() {
		if (!draftSaveable) return false;
		return startDraftSave(draftKey, draftSnapshot());
	}

	async function restoreDraft(id: string) {
		const current = $session;
		if (!current) return;
		if (!empty || (blog && (articleTitle.trim() || articleTags.length))) {
			pendingRestoreId = id;
			return;
		}
		await finishDraftSaves();
		if ($session !== current) return;
		pendingRestoreId = null;
		const draft = await drafts.restore(id);
		if (!draft || $session !== current) return;
		const missingImages = draft.missingImages ?? 0;
		activeDraftTarget = undefined;
		lastSavedDraftKey = '';
		lastAttemptedDraftKey = '';
		draftSaveStatus = 'idle';
		draftListOpen = false;
		draftError = '';
		// previewUrl は保存していないので、blob から作り直す。解放は
		// ImageAttachmentEditor / LinkCardEditor の既存ライフサイクルに任せる。
		text = draft.text;
		if (blog) {
			articleTitle = draft.articleTitle ?? '';
			articleTags = [...(draft.articleTags ?? [])];
		}
		mentions = [...draft.mentions];
		emojis = [...(draft.emojis ?? [])];
		attachments = draft.images.map((image) => ({
			...image,
			previewUrl: URL.createObjectURL(image.blob),
		}));
		// 画像ごとにCWを選べた頃の下書きは、1枚でも付いていれば全件をぼかす側へ寄せる。
		mediaWarning = draft.images.some((image) => image.contentWarning);
		linkCards = draft.linkCards.map((card) => ({
			...card,
			previewUrl: card.thumbnail ? URL.createObjectURL(card.thumbnail) : undefined,
		}));
		dismissedUrls = [...draft.dismissedUrls];
		quotePick.restore(draft.quoteUri, $session?.did);
		if (missingImages) draftError = m.draftImagesLoadFailed({ count: missingImages });
	}

	async function confirmRestore() {
		const current = $session;
		const id = pendingRestoreId;
		if (!id || !current) return;
		await finishDraftSaves();
		if ($session !== current) return;
		clearComposer();
		await restoreDraft(id);
	}

	/** 執筆ページで既存の記事を保存する（BLOG-03・BLOG-07）。公開範囲・下書きは扱わない。 */
	async function submitEdit(target: BlogEditTarget) {
		if (
			empty ||
			busy ||
			!$session ||
			articleTitleMissing ||
			!contentWarningValid ||
			!articleReady ||
			articleBlockedReason
		)
			return;
		const postedAttachments = attachments.filter((image) => imageState(image) !== 'detached');
		const knownInline = new Set(
			postedAttachments.flatMap((image) =>
				inlineCids[image.id] ? [`${$session.did}/${inlineCids[image.id]}`] : [],
			),
		);
		const body = `${articleHeading}${pruneInlineImages(text, knownInline)}`;
		const shift = <T extends { start: number; end: number }>(list: T[]) =>
			list.map((item) => ({
				...item,
				start: item.start + articleHeading.length,
				end: item.end + articleHeading.length,
			}));
		const draft = preparePostDraft(
			body,
			undefined,
			undefined,
			[],
			linkCards,
			shift(mentions),
			shift(emojis),
			false,
			false,
			false,
			[],
			undefined,
			{ article: true },
		);
		const tags = [...new Set([...tagsFromFacets(draft.facets), ...articleTags])];
		busy = true;
		onsendingchange?.(true);
		error = '';
		try {
			const result = await updatePost(target.rkey, draft, postedAttachments.map(toPostEditImage), {
				collection: DOCUMENT,
				tags,
			});
			tagFavorites.recordUsed(tags);
			const post: PostView = {
				...target.post,
				cid: result.response.data.cid,
				text: draft.text,
				facets: draft.facets as PostView['facets'],
				langs: draft.langs,
				images: result.imageViews?.length ? result.imageViews : undefined,
				linkCards: result.linkCardViews.length ? result.linkCardViews : undefined,
				edited: true,
			};
			savedArticles.set(post, tags);
			saved = true;
			await Promise.resolve(onposted(target.uri)).catch(() => undefined);
		} catch (e) {
			error = postSubmissionErrorMessage(e);
		} finally {
			busy = false;
			onsendingchange?.(false);
		}
	}

	export async function submit() {
		if (editing) return submitEdit(editing);
		if (
			empty ||
			videoPending ||
			(!blog && graphemes > 3000) ||
			busy ||
			!$session ||
			articleTitleMissing ||
			!contentWarningValid ||
			!articleReady ||
			articleBlockedReason ||
			kossoriReplyBlockedReason ||
			radioScopeBlocked ||
			listBlockedReason ||
			(listScope && listScopeGranted !== true) ||
			(scope === 'external' && !externalEligible)
		)
			return;
		// 初めてリストで投稿するときは、読める人を一度だけ示してから送る（POST-14）。
		if (listScope && !listThread && !listNoticeSeen($session.did)) {
			listNoticeOpen = true;
			return;
		}
		// ニュースも引用先はこの時点で作る。失敗したらリンクカードに戻して止める（NEWS-08）。
		let newsRef: StrongRef | undefined;
		const newsUrl = newsPick.url;
		if (newsUrl) {
			if (!newsPick.ready) return;
			busy = true;
			error = '';
			try {
				newsRef = await newsPick.resolve();
			} catch {
				return;
			} finally {
				busy = false;
			}
		} else void newsPick.discardCreated();
		// ラジオの引用先は投稿するこの時点で作る（キャンセルしたら何も残らない）。
		// 同じ回は rkey が同じなので、何度ポストしてもレコードは1つ。
		let radioRef: { uri: string; cid: string } | undefined;
		if (quoteTarget?.radio) {
			busy = true;
			error = '';
			try {
				radioRef = await createRadioRecord(quoteTarget.radio.slotKey);
			} catch {
				error = m.radioQuoteFailed();
				return;
			} finally {
				busy = false;
			}
		}
		const wantsCrosspost = scope === 'external' && externalEligible;
		const target: CrosspostTarget = {};
		if (crosspostTargetRef && replyTarget)
			target.reply = { root: crosspostTargetRef.threadRoot, parent: crosspostTargetRef.tail };
		else if (quoting) {
			if (crosspostTargetRef && quoteCopyUsable) target.quote = crosspostTargetRef.root;
			else target.quoteLink = quoteLink;
		} else if (newsRef) target.quoteLink = quoteLinkUrl({ news: newsRef });
		// 投稿本文はここで確定するので、クリア前にタイトルを解決しておく。
		const article = publishesArticle ? { title: (headingTitle ?? articleTitle).trim() } : undefined;
		// ブログのタイトルは本文の先頭見出しとして保存する。こうしておくと Nagi の
		// タイムラインでも記事のタイトルが見出しとして読めるし、編集で本文を直せば
		// 記事側のタイトルも extractTitle でそのまま追従する。
		// 下書きから戻した本文などで、添付の無い Nagi の画像行が残っていたら落とす
		// （書き出すと、他のリーダーでは存在しない blob を指す壊れた画像になる）。
		// 記事の本文から行を消した画像は投稿しない。
		const postedAttachments = attachments.filter((image) => imageState(image) !== 'detached');
		const knownInline = new Set(
			postedAttachments.flatMap((image) =>
				inlineCids[image.id] ? [`${$session.did}/${inlineCids[image.id]}`] : [],
			),
		);
		const body = `${articleHeading}${blog ? pruneInlineImages(text, knownInline) : text}`;
		// メンション・絵文字の選択は text 上の文字オフセットなので、
		// 先頭へ見出しを差し込んだぶんだけずらしてから facet 化させる。
		const shift = <T extends { start: number; end: number }>(list: T[]) =>
			articleHeading
				? list.map((item) => ({
						...item,
						start: item.start + articleHeading.length,
						end: item.end + articleHeading.length,
					}))
				: list;
		const reply = replyTarget ? { root: replyTarget.root, parent: replyTarget.parent } : undefined;
		const replyPost = replyTarget?.post;
		const flags = postSilentFlags({
			reply: Boolean(reply),
			replyToBot,
			replyGate,
			silentReply,
		});
		const quotedPost = quoteTarget?.post ?? quotePick.post;
		const quoteRef =
			radioRef ??
			newsRef ??
			(quoteTarget ? { uri: quoteTarget.uri, cid: quoteTarget.cid } : quotePick.ref);
		const draft = preparePostDraft(
			body,
			reply,
			quoteRef,
			postedAttachments,
			newsRef ? linkCards.filter((card) => card.uri !== newsUrl) : linkCards,
			shift(mentions),
			shift(emojis),
			kossori,
			flags.botSilent,
			flags.silentReply,
			selfLabels,
			video?.toRecord(),
			{ article: Boolean(article) },
		);
		// preparePostDraft の引数はすでに多いので、記事フラグと返信できる人は組み立て後に足す。
		if (article) draft.article = true;
		if (flags.replyGate) draft.replyGate = flags.replyGate;
		const optimisticId = optimisticPosts.add(draft, $session.did, {
			...(replyPost && { replyParent: replyPost }),
			...(quotedPost && { quote: quotedPost }),
			threadKossori: kossori,
			threadListOnly: listScope,
			...(article && {
				articleTags: [...new Set([...tagsFromFacets(draft.facets), ...articleTags])],
			}),
		});
		// 表示中のフィードに楽観カードが出たらそこへ、確定したらその投稿へ画面を寄せる。
		// 出せないフィード（検索タブなど）や投稿できない画面では導線へ切り替わる。
		// ブログは保存後に記事ページへ移るので、フィードへの追従は使わない。
		if (!blog)
			postFollow.begin(optimisticId, {
				...(reply ? { threadRootUri: reply.root.uri } : {}),
			});
		busy = true;
		onsendingchange?.(true);
		error = '';
		warning = '';
		draftError = '';
		try {
			const assets = await uploadPostAssets(draft);
			// 本文に書いた URL の CID が、PDS の付けた CID と一致するか確かめる。
			// 食い違うと本文の画像が存在しない blob を指すので、公開前に止める。
			if (article) {
				const uploaded = new Set(assets.images.map((image) => blobRefCid(image.image)));
				for (const key of knownInline) {
					if (!uploaded.has(key.slice(key.lastIndexOf('/') + 1)))
						throw new Error(m.articleInlineImageMismatch());
				}
			}
			// coverImage は lexicon で 1MB 未満。ヘッダーは圧縮済みだが、本文の画像が先頭の
			// ときは超えうるので、そのときはカバーを付けない（記事自体は出す）。
			const firstImage = assets.images[0]?.image;
			const cover = firstImage && usableAsCoverImage(firstImage) ? firstImage : undefined;
			const created = article
				? await publishStandardSiteDocument({
						title: article.title,
						markdown: draft.text,
						publishedAt: draft.createdAt,
						tags: [...new Set([...tagsFromFacets(draft.facets), ...articleTags])],
						...(cover ? { coverImage: cover } : {}),
						nagi: {
							facets: draft.facets,
							langs: draft.langs,
							...(assets.images.length
								? { embed: { $type: 'com.suibari.nagi.post#images', images: assets.images } }
								: {}),
							linkCards: assets.cards,
							...(draft.botSilent ? { botSilent: true } : {}),
							...(draft.replyGate ? { replyGate: draft.replyGate } : {}),
						},
						...(draft.labels ? { labels: draft.labels } : {}),
					})
				: listScope
					? await createListPost(draft)
					: await createPost(draft, assets);
			optimisticPosts.markCreated(optimisticId, created);
			// タグパレットの「最近使った」。投稿に成功したタグだけを積む。
			tagFavorites.recordUsed([...tagsFromFacets(draft.facets), ...(article ? articleTags : [])]);
			if (!blog)
				postFollow.settle(created.uri, postPageHref({ uri: created.uri, article: draft.article }));
			if (article)
				savedArticles.set(createdArticleView(draft, assets, created, $session.did), [
					...new Set([...tagsFromFacets(draft.facets), ...articleTags]),
				]);
			// こっそりは AppView が正本なので、PDS から取り直させる ensureRecord は呼ばない。
			// リスト限定は space が正本で、取り込みは createListPost が依頼済み。
			if (!draft.kossori && !listScope)
				await ensureRecord(created.uri, created.cid).catch(() => undefined);
			if (wantsCrosspost && !listScope && !article && !draft.kossori && !crosspostDraftBlock(draft))
				warning =
					(await crosspostAfterPost(
						draft,
						assets,
						target,
						{ uri: created.uri, cid: created.cid },
						bskyGates,
					)) ?? warning;
			const rkey = created.uri.slice(created.uri.lastIndexOf('/') + 1);
			// 記事の canonical URL。standard.site の document.path と同じ組み立て方。
			const articleUrl = `${NAGI_PUBLIC_ORIGIN}/blog/${$session.did}/${rkey}`;
			// 記事の Bluesky ティーザーは、Nagi の URL を載せるので投稿の後に出す。
			// 失敗しても記事は成立しているので、エラーではなく警告として伝える。
			let bskyPostRef: { uri: string; cid: string } | undefined;
			if (wantsCrosspost && article && !draft.cwRestricted && !draft.quote) {
				if (!getCrosspostEnabled() || !(await hasCrosspostScope()))
					warning = m.crosspostPermissionMissing();
				else
					try {
						// 記事はリンク付きの投稿通知とリンクカードを1件出す。
						// document と publication の強参照を添えると、Bluesky が記事カードで出す。
						// 取れなければ通常のリンクカードで出す（ティーザー自体は止めない）。
						const publicationRef = await getPublicationRef().catch(() => undefined);
						bskyPostRef = await crosspostArticleToBluesky(draft, assets, {
							url: articleUrl,
							title: article.title,
							teaser: m.articleCrosspostText(),
							...(publicationRef
								? { associatedRefs: [{ uri: created.uri, cid: created.cid }, publicationRef] }
								: {}),
						});
					} catch (e) {
						warning = e instanceof Error ? e.message : m.crosspostFailed();
					}
			}
			if (article && bskyPostRef) {
				await updateStandardSiteDocument(rkey, { markdown: draft.text, bskyPostRef }).catch(
					(cause) => {
						warning = cause instanceof Error ? cause.message : m.standardSiteFailed();
					},
				);
			}
			// 返信の範囲はスレッドで決まる（こっそりスレッドは固定、公開スレッドはこっそり不可）ので、
			// 次の新規投稿の既定として残さない。
			if (!replyTarget) setLastPostScope(scope);
			// 投稿開始前から進行中だった自動保存を待ち、その保存分も確実に片付ける。
			await finishDraftSaves();
			const savedDraftId = activeDraftTarget?.id;
			if (savedDraftId) await drafts.remove(savedDraftId).catch(() => undefined);
			// 成功するとモーダルは閉じるので、警告は画面下の案内で伝える。
			if (warning)
				postFollowNotice.warn(postPageHref({ uri: created.uri, article: draft.article }), warning);
			clearComposer();
			if (blog) saved = true;
			await Promise.resolve(onposted(created.uri)).catch(() => undefined);
		} catch (e) {
			optimisticPosts.remove(optimisticId);
			if (!blog) postFollow.fail();
			error = postSubmissionErrorMessage(e);
		} finally {
			busy = false;
			onsendingchange?.(false);
		}
	}

	const scopeLabel = $derived(
		scope === 'kossori'
			? m.postScopeKossoriShort()
			: scope === 'list'
				? m.postScopeListShort()
				: scope === 'external'
					? m.postScopeBlueskyShort()
					: m.postScopeFeedShort(),
	);
	const scopeIcon = $derived(
		scope === 'kossori'
			? 'hide'
			: scope === 'list'
				? 'lock'
				: scope === 'external'
					? 'bluesky'
					: 'home',
	);

	/** 記事の書き込み権限が無いときに、その場で追加の認可を取りに行く。 */
	/*
		botたんラジオの引用は、投稿するときに本人の repo へ公開レコードを書く。その権限は
		ラジオの引用で初めて要るので、無い人には投稿前に再認可を案内する（既存機能には影響しない）。
	*/
	let radioScopeReady = $state<boolean | undefined>(undefined);
	$effect(() => {
		const radio = quoteTarget?.radio;
		if (!radio) {
			radioScopeReady = undefined;
			return;
		}
		let cancelled = false;
		radioScopeReady = undefined;
		void hasRadioScope().then((ready) => {
			if (!cancelled) radioScopeReady = ready;
		});
		return () => {
			cancelled = true;
		};
	});
	const radioScopeBlocked = $derived(Boolean(quoteTarget?.radio) && radioScopeReady !== true);

	async function authorizeArticle() {
		if (!$session || reauthorizingArticle) return;
		reauthorizingArticle = true;
		try {
			await signIn($session.did, { ...(await grantedOptIns()), refreshPermissions: true });
		} finally {
			reauthorizingArticle = false;
		}
	}
	const appliedShareParts = new Set<string>();

	export function getShareState(): ShareComposerState {
		return {
			busy: busy || imageProcessing,
			ready: Boolean($session?.did && loadedDid === $session.did),
			hasContent: !empty || Boolean(quotePick.ref),
			hasTarget: Boolean(replyTarget || quoteTarget || quotePick.ref || quotePick.pending),
			scope,
		};
	}

	/**
	 * 外から渡された画像を添付する（UI-18）。こっそりは画像を持てないので、まだ何も書いて
	 * いなければフィードへ切り替え、書きかけがあれば黙って公開しないよう添付せずに知らせる。
	 */
	export async function attachImages(images: SeedImage[]): Promise<void> {
		if (scope === 'kossori' || (scope === 'list' && !listThread)) {
			if (!empty || quotePick.ref) {
				error = m.composerSeedImageKossori();
				return;
			}
			scope = 'feed';
		}
		error = '';
		busy = true;
		const errors: string[] = [];
		try {
			for (const { file, alt } of images) {
				if (attachments.length >= MAX_IMAGE_COUNT) {
					errors.push(m.postImageCountError());
					break;
				}
				const result = await processSelectedImage(file);
				if (result.image) attachments = [...attachments, { ...result.image, alt }];
				else errors.push(result.error);
			}
		} finally {
			busy = false;
		}
		if (errors.length) error = errors.join('\n');
	}

	export async function importShared(content: SharedContent, did: string): Promise<string[]> {
		const current = getShareState();
		if (
			current.busy ||
			!current.ready ||
			current.hasTarget ||
			$session?.did !== did ||
			(content.files.length && (scope === 'kossori' || scope === 'list'))
		)
			return [m.shareWait()];
		const errors: string[] = [];
		const staged: { part: string; image: ImageAttachment }[] = [];
		const parts: string[] = [];
		const keyFor = (part: string) => `${did}:${content.id}:${part}`;
		const originalText = text;
		const originalImages = attachments;
		const stillCurrent = () => $session?.did === did && loadedDid === did;
		let applied = false;
		busy = true;
		onsendingchange?.(true);
		try {
			if (content.text) parts.push('text');
			for (const item of content.files) {
				if (!stillCurrent()) return [m.shareAccountChanged()];
				if (appliedShareParts.has(keyFor(item.id))) {
					parts.push(item.id);
					continue;
				}
				if (attachments.length + staged.length >= MAX_IMAGE_COUNT) {
					errors.push(m.postImageCountError());
					break;
				}
				const result = await processSelectedImage(item.file);
				if (result.image) staged.push({ part: item.id, image: result.image });
				else errors.push(result.error);
			}
			if (!stillCurrent()) return [m.shareAccountChanged()];
			if (content.text && !appliedShareParts.has(keyFor('text')))
				text = text.trim() ? `${text}\n\n${content.text}` : content.text;
			attachments = [...attachments, ...staged.map(({ image }) => image)];
			parts.push(...staged.map(({ part }) => part));
			for (const part of parts) appliedShareParts.add(keyFor(part));
			applied = true;
			await acknowledgeShare(content.id, parts);
			return stillCurrent() ? errors : [m.shareAccountChanged()];
		} finally {
			try {
				if (applied && !stillCurrent()) {
					text = originalText;
					attachments = originalImages;
					for (const part of parts) appliedShareParts.delete(keyFor(part));
					applied = false;
					await restoreShare(content);
				}
			} finally {
				if (!applied) for (const { image } of staged) URL.revokeObjectURL(image.previewUrl);
				busy = false;
				onsendingchange?.(false);
			}
		}
	}
</script>

<!--
	モーダルと執筆ページ専用なので、以前タイムラインとの一体感のために付けていた吹き出し
	（.post-row.mine / .bubble のアクセント枠としっぽ）とアバターは持たない。
-->
<section class="composer" class:rich={isWideComposer(mode)} class:blog>
	{#snippet editorTools()}
		<!-- こっそり・リストは画像を持てない。セルフラベルも統合CWメニュー側で無効にする。 -->
		{#if !medialess}
			<!-- 画像ボタンから動画も選べる。ブログには動画を載せる場所が無いので画像だけ。 -->
			<!-- ブログは standard.site の document に枚数の上限が無いので、Nagi でも絞らない。 -->
			<ImageAttachmentPicker
				bind:this={imagePicker}
				bind:attachments
				bind:video
				bind:processing={imageProcessing}
				allowVideo={!blog}
				maxCount={blog ? Infinity : MAX_IMAGE_COUNT}
				disabled={busy}
			/>
		{/if}
	{/snippet}

	{#if replyTarget}
		<ComposerTargetCard
			kind="reply"
			author={replyTarget.post.author}
			disabled={busy}
			onremove={() => composerHost.clearReply()}
		>
			<PostModerationGuard post={replyTarget.post}>
				<p class="composer-target-text">{replyTarget.post.text}</p>
			</PostModerationGuard>
		</ComposerTargetCard>
	{:else if quoteTarget}
		<ComposerTargetCard
			kind="quote"
			author={quoteTarget.post?.author}
			name={quoteTarget.news
				? quoteTarget.news.sourceName || 'News'
				: quoteTarget.radio
					? m.radioQuoteLabel()
					: undefined}
			disabled={busy}
			onremove={() => composerHost.clearQuote()}
		>
			{#if quoteTarget.post}
				<PostModerationGuard post={quoteTarget.post}>
					<p class="composer-target-text">{quoteTarget.post.text}</p>
				</PostModerationGuard>
			{:else if quoteTarget.news}
				<p class="composer-target-text">{quoteTarget.news.title}</p>
			{:else if quoteTarget.radio}
				<p class="composer-target-text">{quoteTarget.radio.artist} - {quoteTarget.radio.title}</p>
			{/if}
		</ComposerTargetCard>
	{/if}
	{#if quoteTarget?.radio && radioScopeReady === false}
		<!-- 送信ボタンが押せない理由になるので、引用先のすぐ下に出す（引用欄は高さを絞っているので外に置く）。 -->
		<div class="composer-radio-permission">
			<p>{m.radioReauthNote()}</p>
			<Button
				variant="secondary"
				size="sm"
				type="button"
				disabled={reauthorizingArticle}
				onclick={authorizeArticle}
			>
				{reauthorizingArticle ? m.standardSiteReauthPending() : m.standardSiteReauthSubmit()}
			</Button>
		</div>
	{/if}

	<div class="composer-body">
		<div class="composer-main">
			{#if blog}
				<!-- タイトルは送信時に本文先頭の「# 見出し」になる（submit の articleHeading）。 -->
				<label class="composer-article-title">
					<span class="visually-hidden">{m.standardSiteTitleLabel()}</span>
					<input
						type="text"
						value={headingTitle ?? articleTitle}
						oninput={(event) => (articleTitle = event.currentTarget.value)}
						maxlength="200"
						disabled={busy}
						readonly={Boolean(headingTitle)}
						placeholder={m.standardSiteTitlePlaceholder()}
					/>
				</label>
				<p class="composer-article-note" class:blocked={Boolean(articleBlockedReason)}>
					<!-- 何か書き始めるまでは急かさない。空のまま投稿しようとした時点で理由を出す。 -->
					{articleBlockedReason ||
						(articleTitleMissing && !empty ? m.articleTitleRequired() : m.standardSiteTitleHint())}
				</p>
				{#if publishingReadinessLoaded && !standardSiteReady}
					<!--
						記事メタ欄の中に置くと、狭い画面では畳まれていて見えない。
						送信ボタンが押せない理由になるので、本文の隣に常に出す。
					-->
					<div class="composer-article-permission">
						<p>{m.standardSiteReauthNote()}</p>
						<Button
							variant="secondary"
							size="sm"
							type="button"
							disabled={reauthorizingArticle}
							onclick={authorizeArticle}
						>
							{reauthorizingArticle ? m.standardSiteReauthPending() : m.standardSiteReauthSubmit()}
						</Button>
					</div>
				{/if}
			{/if}
			<ComposerEditor
				bind:this={composerEditor}
				{ontextinput}
				{oncompositionchange}
				bind:value={text}
				bind:mentions
				bind:emojis
				placeholder={m.composerPlaceholder()}
				ariaLabel={m.composerAria()}
				disabled={busy}
				contentWarningLabelsEnabled={!medialess && !editing}
				bind:selfLabels
				mediaWarningEnabled={!medialess && !editing}
				bind:mediaWarning
				{hasMedia}
				{mode}
				embeds={editorEmbeds}
				onsubmit={() => submit()}
				onpaste={(event) => {
					// Nagi のスレッドURL単体なら引用として引き取る（そのとき本文へは入らない）。
					// それ以外は素通しするので、画像ペーストは従来どおり動く。
					// ブログは引用を持てない（記事にできなくなる）ので、URLのまま本文へ入れて
					// 通常のリンクカードとして扱わせる。
					if (isPlainPostMode(mode))
						quotePick.handlePaste(event, $session?.did, (url) =>
							composerEditor?.insertAtCaret(url),
						);
					imagePicker?.handlePaste(event);
				}}
				tools={editorTools}
			/>
			<!-- URL取得や Object URL の管理を途切れさせないため、空の間も子はマウントしておく。 -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (スクロール領域をキーボードでも操作可能にする) -->
			<div
				class="composer-embeds"
				role="region"
				tabindex={hasEmbeds ? 0 : undefined}
				aria-label={m.composerEmbedsAria()}
				hidden={!hasEmbeds}
			>
				{#if !medialess}
					<ImageAttachmentEditor
						bind:attachments
						disabled={busy}
						hideFirst={blog && Boolean(attachments[0]?.header)}
						hiddenIds={hiddenAttachmentIds}
					/>
					<VideoAttachmentEditor bind:video disabled={busy} />
					<LinkCardEditor
						bind:this={linkCardEditor}
						{text}
						bind:cards={linkCards}
						bind:dismissedUrls
						bind:loading={linkCardLoading}
						disabled={busy}
						article={blog}
						inline={inlineEmbeds}
						newsUrl={newsPick.url}
						{newsAllowed}
						onaddnews={(uri) => void newsPick.enable(uri)}
					/>
				{/if}
				<ComposerQuoteEditor quote={quotePick} disabled={busy} />
				<ComposerNewsPick
					pick={newsPick}
					card={linkCards.find((card) => card.uri === newsPick.url)}
					disabled={busy}
					reauthorizing={reauthorizingArticle}
					onreauthorize={authorizeArticle}
				/>
			</div>
		</div>
		{#if blog}
			<div class="composer-side">
				<ComposerArticleMeta
					bind:attachments
					bind:tags={articleTags}
					disabled={busy}
					editing={Boolean(editing)}
				/>
				{@render aside?.()}
			</div>
		{/if}
	</div>
	<div class="composer-foot">
		<!-- 編集では届け先と下書きを変えない（公開時に決まったものを保つ）。 -->
		{#if !editing}<button
				class="scope-button"
				type="button"
				disabled={busy}
				aria-haspopup="dialog"
				aria-expanded={scopeDialogOpen}
				aria-label={m.postScopeOpenAria({ scope: scopeLabel })}
				title={m.postScopeOpenAria({ scope: scopeLabel })}
				onclick={() => (scopeDialogOpen = true)}
			>
				<Icon name={scopeIcon} size={15} />
				<span>{scopeLabel}</span>
				{#if replyGate !== 'everyone'}<span
						class="scope-button-flag"
						role="img"
						aria-label={m.nagiReplyLimited()}
						title={m.nagiReplyLimited()}
						><Icon
							name={replyGate === 'nobody' ? 'replyOff' : replyGate === 'human' ? 'botOff' : 'bot'}
							size={14}
						/></span
					>{/if}
				{#if replyTarget && silentReply}<span
						class="scope-button-flag"
						role="img"
						aria-label={m.silentReplyLabel()}
						title={m.silentReplyLabel()}><Icon name="bellOff" size={14} /></span
					>{/if}
			</button>{/if}
		<div class="composer-status">
			<span>{graphemes}{blog ? '' : ' / 3000'}</span>
		</div>
		{#if !editing}<div class="draft-control">
				<button
					class="icon-action draft-open"
					type="button"
					disabled={busy}
					aria-label={m.draftListOpen()}
					title={m.draftListOpen()}
					onclick={() => (draftListOpen = true)}
					><Icon name="draft" size={18} />{#if drafts.count}<span class="draft-count"
							>{drafts.count}</span
						>{/if}</button
				>
				{#if isWideComposer(mode) && draftSaveStatus !== 'idle'}
					<span class="draft-save-status" aria-live="polite">
						{draftSaveStatus === 'saving' ? m.draftSaving() : m.draftSaved()}
					</span>
				{/if}
			</div>{/if}
		<div class="composer-submit-actions">
			<Button
				variant="primary"
				class="submit-primary"
				type="button"
				disabled={!submittable}
				aria-label={busy ? m.composerSubmitting() : editing ? m.save() : m.composerSubmitNagi()}
				title={busy
					? m.composerSubmitting()
					: videoPending
						? m.videoNotReady()
						: editing
							? m.save()
							: m.composerSubmitNagi()}
				onclick={() => submit()}
			>
				{#if busy}<Spinner inline size="sm" decorative />
				{:else}<Icon name="send" size={18} />{/if}
				<span
					>{busy ? m.composerSubmitting() : editing ? m.save() : m.composerSubmitNagiShort()}</span
				>
			</Button>
		</div>
	</div>
	<!-- Bluesky には画像と動画を混ぜる embed が無いので、動画だけを送る（crosspost/bluesky.ts の buildEmbed）。 -->
	{#if scope === 'external' && video && attachments.length}<p class="draft-image-note">
			{m.crosspostVideoOnly()}
		</p>{/if}
	{#if attachments.length && !editing && !spaceStorage}<p class="draft-image-note">
			{m.draftImagesUnsupported()}
		</p>{/if}
	{#if kossoriReplyBlockedReason}<p class="error" role="status">
			{kossoriReplyBlockedReason}
		</p>{/if}
	{#if listBlockedReason && !kossoriReplyBlockedReason}<p class="error" role="status">
			{listBlockedReason}
		</p>{/if}
	{#if listScope && !listBlockedReason && listScopeGranted === false}<p class="error" role="status">
			{m.listScopeReauth()}
			<button type="button" disabled={reauthorizingList} onclick={authorizeList}
				>{reauthorizingList ? m.standardSiteReauthPending() : m.standardSiteReauthSubmit()}</button
			>
		</p>{/if}
	{#if listNoticeOpen}<div
			class="list-notice"
			role="alertdialog"
			aria-labelledby="list-notice-title"
		>
			<h3 id="list-notice-title">{m.listFirstNoticeTitle()}</h3>
			<p>{m.listFirstNoticeBody()}</p>
			<div class="list-notice-actions">
				<Button variant="ghost" onclick={() => (listNoticeOpen = false)}>{m.cancel()}</Button>
				<Button onclick={confirmListNotice}>{m.listFirstNoticeConfirm()}</Button>
			</div>
		</div>{/if}
	{#if error}<p class="error" role="alert">{error}</p>{/if}{#if draftError}<p class="error">
			{draftError}
		</p>{/if}{#if warning}<p class="error">
			{m.postedWithWarning({ reason: warning })}
		</p>{/if}
</section>
{#if scopeDialogOpen}
	<PostScopeDialog
		{scope}
		{externalEligible}
		{externalDisabledReason}
		kossoriDisabled={blog || publicReply}
		kossoriDisabledReason={blog
			? m.postScopeKossoriArticle()
			: publicReply
				? m.postScopeKossoriPublicReply()
				: ''}
		onselect={(next) => {
			scope = next;
			setLastPostScope(next);
		}}
		bind:bskyGates
		bskyReplyApplicable={!replyTarget}
		listDisabled={Boolean(listDisabledReason) || publicReply}
		listDisabledReason={listDisabledReason || (publicReply ? m.postScopeListPublicReply() : '')}
		scopeLocked={kossoriThread || listThread}
		scopeLockedReason={kossoriThread
			? m.postScopeKossoriDetail()
			: listThread
				? m.postScopeListLocked()
				: ''}
		bind:replyGate={
			() => replyGatePreference.value, (next) => next && replyGatePreference.set(next)
		}
		bind:silentReply={
			() => (replyTarget ? silentReply : undefined), (next) => (silentReply = Boolean(next))
		}
		{replyToBot}
		onclose={() => (scopeDialogOpen = false)}
	/>
{/if}
{#if draftListOpen}
	<DraftListDialog
		cansave={draftSaveable && !busy}
		onsavecurrent={async () => {
			if (await saveDraft()) draftListOpen = false;
		}}
		onrestore={restoreDraft}
		onclose={() => (draftListOpen = false)}
	/>
{/if}
{#if pendingRestoreId}
	<!-- 背景クリックは取り消し扱い。他の確認ダイアログと同じ。 -->
	<div
		class="draft-backdrop"
		role="presentation"
		onclick={(event) => event.target === event.currentTarget && (pendingRestoreId = null)}
	>
		<div class="draft-dialog draft-confirm" role="dialog" aria-modal="true">
			<p>{m.draftRestoreOverwrite()}</p>
			<div class="delete-actions">
				<Button variant="secondary" type="button" onclick={() => (pendingRestoreId = null)}
					>{m.cancel()}</Button
				>
				<Button variant="danger" type="button" onclick={confirmRestore}>{m.draftRestore()}</Button>
			</div>
		</div>
	</div>
{/if}
