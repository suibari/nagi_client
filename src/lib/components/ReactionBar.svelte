<script lang="ts">
	import { welcomeTutorial } from '$lib/onboarding/tutorial.svelte';
	import { onDestroy, tick } from 'svelte';
	import type { ActorView, EmojiView, ReactionView } from '$lib/api/types';
	import { session, userPdsServer } from '$lib/oauth/session.svelte';
	import {
		ReactionMigratingError,
		sendReaction,
		withdrawReaction,
	} from '$lib/private-space/reactions';
	import { playSound } from '$lib/sound/sound.svelte';
	import { postFollowNotice } from '$lib/feed/post-follow.svelte';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import { myProfile } from '$lib/profile/me.svelte';
	import AvatarLink from './AvatarLink.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import BluemojiMedia from './BluemojiMedia.svelte';
	import QuickEmojiPalette from './QuickEmojiPalette.svelte';
	import ReactionStamp from './ReactionStamp.svelte';
	import Icon from './shell/Icon.svelte';
	import EmojiContextMenu from './EmojiContextMenu.svelte';
	import EmojiExplanationReportDialog from './EmojiExplanationReportDialog.svelte';
	import ReportDialog from './ReportDialog.svelte';
	import { contextMenuTrigger } from '$lib/actions/context-menu';
	import { addFavorite, isFavorite, loadFavorites, removeFavorite } from '$lib/emoji/favorites';
	import { reactionChoiceKey } from '$lib/emoji/reactionUsage';
	import { visibleReactions } from '$lib/emoji/hiddenEmoji';
	import { isSuggestableReactionUri } from '$lib/emoji/reactionSuggestions';
	import {
		emojiExplanationTrigger,
		explanationPopover,
	} from '$lib/emoji/explanationPopover.svelte';
	import { emojiExplanations, type EmojiExplanation } from '$lib/emoji/explanations';
	import { emojiCardHost } from '$lib/emoji/emojiCardHost.svelte';
	import { TRILINES_HEART, TRILINES_HEARTS } from '$lib/trilines/records';
	import { notifyFailure } from '$lib/errors/failure-notice';
	let {
		uri,
		cid,
		reactions = [],
		pickerOpen = $bindable(false),
		pickerAnchor,
		ontoggled,
		onchange,
		onpickerclose,
		onloginrequired,
		showReactors = false,
		readOnly = false,
		trilinesHref,
		suggest = false,
	}: {
		uri: string;
		cid: string;
		reactions?: ReactionView[];
		pickerOpen?: boolean;
		pickerAnchor?: HTMLElement;
		ontoggled?: (active: boolean) => void;
		/** 同じ投稿を複数箇所に表示するとき、楽観的な反応状態を共有する。 */
		onchange?: (reactions: ReactionView[]) => void;
		onpickerclose?: () => void;
		onloginrequired?: () => void;
		/** リアクション先の本人にだけ送信者を見せる。呼び出し元で所有者確認した場合のみ有効化する。 */
		showReactors?: boolean;
		/** 履歴など、リアクションの表示だけを許可して追加・解除をさせない場所。 */
		readOnly?: boolean;
		/** TriLinesAtで♡が付いた3行日記の、TriLinesAtの日記へのリンク（DIARY-12）。アイコンは showReactors のときだけ出す。 */
		trilinesHref?: string;
		/** パレットに「おすすめ」を出す（EMOJI-15）。ポストとブログの呼び出し元だけが渡す。 */
		suggest?: boolean;
	} = $props();
	// The appview only learns about reactions via jetstream (a few seconds behind),
	// so we keep an optimistic local copy and ignore prop-driven resets for a while
	// after a local toggle — otherwise the next feed refresh would undo the click.
	const HOLD_MS = 15_000;
	// svelte-ignore state_referenced_locally -- initial snapshot; kept in sync by the $effect below
	let local = $state<ReactionView[]>([...reactions]);
	let holdUntil = 0;
	let unavailable = $state<string[]>([]);
	let stamp = $state<
		{ id: number; emoji: string; bluemoji?: EmojiView; left: number; top: number } | undefined
	>();
	let stampId = 0;
	let stampTimer: ReturnType<typeof setTimeout> | undefined;
	const reactionButtons = new Map<string, HTMLElement>();
	function registerReactionButton(node: HTMLElement, key: string) {
		reactionButtons.set(key, node);
		return {
			update(nextKey: string) {
				if (nextKey === key) return;
				reactionButtons.delete(key);
				key = nextKey;
				reactionButtons.set(key, node);
			},
			destroy() {
				if (reactionButtons.get(key) === node) reactionButtons.delete(key);
			},
		};
	}
	onDestroy(() => {
		if (stampTimer) clearTimeout(stampTimer);
	});
	$effect(() => {
		const incoming = reactions;
		if (Date.now() >= holdUntil) local = [...incoming];
	});
	// カスタム絵文字は同じ :name: でも作者ごとに別物なので、item の URI で区別する。
	const keyOf = (reaction: ReactionView) => reaction.bluemoji?.uri ?? reaction.emoji;
	const reactedByViewer = (reaction: ReactionView) =>
		reaction.reactedByMe ||
		Boolean($session?.did && reaction.reactors.some((actor) => actor.did === $session?.did));
	const isTrilinesHeart = (reaction: ReactionView) =>
		Boolean(trilinesHref) && !reaction.bluemoji && TRILINES_HEARTS.includes(reaction.emoji);
	// TriLinesAtの♡は、Nagiの❤️と同じ並びに合流させる。Nagiに❤️が無ければ空の❤️を末尾に足す。
	const shown = $derived.by(() => {
		const visible = visibleReactions(local);
		if (!trilinesHref || visible.some(isTrilinesHeart)) return visible;
		return [...visible, { emoji: TRILINES_HEART, reactors: [] }];
	});
	// EMOJI-06: リアクションの絵文字の右クリック／長押しメニュー。送り手の通報は置かない（MOD-04）。
	// タッチでは解説（EMOJI-09）をこのメニューの先頭に出す。解説はメニューを開いてから引く。
	let menu = $state<{
		reaction: ReactionView;
		x: number;
		y: number;
		message?: string;
		explanation?: EmojiExplanation | null;
	}>();
	let reportEmoji = $state<EmojiView>();
	let reportExplanation = $state<EmojiView>();
	const menuEmoji = (reaction: ReactionView) => reaction.bluemoji ?? reaction.emoji;
	const openMenu = (reaction: ReactionView) => ({
		onopen: (x: number, y: number) => {
			explanationPopover.hide();
			const opened = { reaction, x, y };
			menu = opened;
			const custom = reaction.bluemoji;
			if (!custom) return;
			void emojiExplanations.get(custom.uri).then((explanation) => {
				if (menu?.reaction === reaction && menu.x === x && menu.y === y)
					menu = { ...menu, explanation };
			});
		},
	});
	const explanationParams = (reaction: ReactionView) =>
		reaction.bluemoji ? { emoji: reaction.bluemoji } : undefined;

	function toggleMenuFavorite() {
		if (!menu) return;
		const emoji = menuEmoji(menu.reaction);
		const current = loadFavorites();
		if (isFavorite(current, emoji)) {
			removeFavorite(
				current,
				reactionChoiceKey(
					typeof emoji === 'string' ? { kind: 'unicode', emoji } : { kind: 'custom', emoji },
				),
			);
		} else if (addFavorite(current, emoji) === current) {
			// 満杯なら元の配列が返る。既存のお気に入りは落とさず、追加できないことを示す。
			menu = { ...menu, message: m.emojiFavoritesFull() };
			return;
		}
		menu = undefined;
	}

	const suggestTarget = $derived(
		suggest && isSuggestableReactionUri(uri)
			? {
					uri,
					exclude: local.flatMap((reaction) =>
						reaction.bluemoji && reactedByViewer(reaction) ? [reaction.bluemoji.uri] : [],
					),
				}
			: undefined,
	);

	const labelOf = (reaction: ReactionView) =>
		reaction.bluemoji ? displayEmojiName(reaction.bluemoji.name) : reaction.emoji;
	// 表示・スタンプ・効果音はクリック時に即座に反映し、通信だけを裏で直列に流す。
	// 通信完了（AppViewへの取り込み依頼まで）を待ってから次のクリックを処理すると、
	// 連続リアクションの2回目以降の反応が目に見えて遅れる。
	// 同じ絵文字は「送りたい状態」と「確定した状態」を持ち、差があるあいだだけ送る。
	// on→off の取り消しは確定した URI が要るので、送信が終わってから行う。
	type Sync = { custom?: EmojiView; emoji: string; want: boolean; done: boolean; uri?: string };
	const syncs = new Map<string, Sync>();
	const pending = new Set<string>();
	let network: Promise<void> = Promise.resolve();
	function toggle(raw: string | EmojiView, origin?: HTMLElement) {
		if (!$session) {
			if (onloginrequired) onloginrequired();
			else location.href = '/login';
			return;
		}
		const custom = typeof raw === 'string' ? undefined : raw;
		const emoji = custom ? custom.name : (raw as string).normalize('NFC');
		const key = custom ? custom.uri : emoji;
		const existing = local.find((r) => keyOf(r) === key);
		const active = Boolean(existing && reactedByViewer(existing));
		let sync = syncs.get(key);
		if (!sync) {
			// 自分のリアクションなのに取り消し先が分からない場合は送れない。
			if (active && !existing?.viewerReactionUri) return;
			sync = { custom, emoji, want: active, done: active, uri: existing?.viewerReactionUri };
			syncs.set(key, sync);
		}
		sync.want = !active;
		holdUntil = Date.now() + HOLD_MS;
		local = active ? withoutViewer(local, key) : withViewer(local, key, custom, emoji);
		onchange?.(local);
		if (!active) {
			// 新規追加では楽観描画されたリアクションボタンを待ち、その中央へ着地させる。
			// 既存ボタンの押下時も同じ基準を使い、パレットの「＋」位置へは出さない。
			void tick().then(() => {
				popStamp(raw, reactionButtons.get(key) ?? origin);
			});
			playSound('react');
		}
		if (sync.want !== sync.done && !pending.has(key)) {
			pending.add(key);
			const target = sync;
			network = network.then(() => flush(key, target));
		}
	}
	function viewerActor(viewerDid: string): ActorView | undefined {
		// 楽観表示用の自分。受け取った本人だけが送信者を見る仕様なので、
		// 他人の投稿への更新では自分のActor情報もリアクター配列へ足さない。
		if (uri.split('/')[2] !== viewerDid) return undefined;
		return (
			local.flatMap((reaction) => reaction.reactors).find((actor) => actor.did === viewerDid) ??
			(myProfile.current?.did === viewerDid
				? ({
						did: viewerDid,
						handle: myProfile.current.handle,
						displayName: myProfile.current.displayName,
						avatar: myProfile.current.avatar,
					} satisfies ActorView)
				: ({ did: viewerDid, handle: viewerDid } satisfies ActorView))
		);
	}
	function withViewer(
		list: ReactionView[],
		key: string,
		custom: EmojiView | undefined,
		emoji: string,
		reactionUri?: string,
	): ReactionView[] {
		const viewerDid = $session?.did;
		const viewer = viewerDid ? viewerActor(viewerDid) : undefined;
		const existing = list.find((r) => keyOf(r) === key);
		if (!existing)
			return [
				...list,
				{
					emoji,
					...(custom ? { bluemoji: custom } : {}),
					reactors: viewer ? [viewer] : [],
					reactedByMe: true,
					...(reactionUri ? { viewerReactionUri: reactionUri } : {}),
				},
			];
		return list.map((r) =>
			keyOf(r) === key
				? {
						...r,
						reactors: viewer
							? [viewer, ...r.reactors.filter((actor) => actor.did !== viewerDid)].slice(0, 5)
							: r.reactors,
						hasMoreReactors: r.hasMoreReactors || r.reactors.length >= 5 || undefined,
						reactedByMe: true,
						viewerReactionUri: reactionUri ?? r.viewerReactionUri,
					}
				: r,
		);
	}
	function withoutViewer(list: ReactionView[], key: string): ReactionView[] {
		const viewerDid = $session?.did;
		return list
			.map((r) =>
				keyOf(r) === key
					? {
							...r,
							reactors: r.reactors.filter((actor) => actor.did !== viewerDid),
							reactedByMe: false,
							viewerReactionUri: undefined,
						}
					: r,
			)
			.filter((r) => keyOf(r) !== key || r.reactors.length > 0 || r.hasMoreReactors);
	}
	async function flush(key: string, sync: Sync) {
		try {
			while (sync.want !== sync.done) {
				if (sync.want) {
					const res = await sendReaction({ uri, cid }, sync.custom ?? sync.emoji);
					sync.done = true;
					sync.uri = res.uri;
					local = local.map((r) =>
						keyOf(r) === key && r.reactedByMe ? { ...r, viewerReactionUri: res.uri } : r,
					);
					welcomeTutorial.markDone('reaction');
				} else {
					if (!sync.uri) throw new Error('Reaction URI is unknown');
					await withdrawReaction(sync.uri);
					sync.done = false;
					sync.uri = undefined;
				}
				// 取り込みが追いつくまで、フィード更新で楽観表示を戻さない。
				holdUntil = Date.now() + HOLD_MS;
			}
			ontoggled?.(local.some(reactedByViewer));
		} catch (error) {
			// 確定している状態へ戻す。
			local = sync.done
				? withViewer(local, key, sync.custom, sync.emoji, sync.uri)
				: withoutViewer(local, key);
			onchange?.(local);
			if (error instanceof ReactionMigratingError) postFollowNotice.notify(m.reactionMigrating());
			// FEED-27。失敗したのは want へ向かう操作。
			else if (sync.want)
				notifyFailure('reaction-add', error, m.reactionAddLead(), { server: userPdsServer });
			else
				notifyFailure('reaction-remove', error, m.reactionRemoveLead(), { server: userPdsServer });
		} finally {
			pending.delete(key);
			if (syncs.get(key) === sync) syncs.delete(key);
		}
	}
	function popStamp(raw: string | EmojiView, origin?: HTMLElement) {
		const rect = (origin ?? pickerAnchor)?.getBoundingClientRect();
		const left = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
		const top = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
		stamp = {
			id: ++stampId,
			emoji: typeof raw === 'string' ? raw : raw.name,
			...(typeof raw === 'string' ? {} : { bluemoji: raw }),
			left,
			top,
		};
		if (stampTimer) clearTimeout(stampTimer);
		stampTimer = setTimeout(() => (stamp = undefined), 800);
	}
</script>

{#if shown.length}
	<div class="reactions">
		{#each shown as reaction (keyOf(reaction))}
			<div class="reaction-group">
				<!-- 読み取り専用でも、キーボードで解説（EMOJI-09）に届くようにフォーカスを受ける。 -->
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				{#if readOnly}<span
						class="reaction-emoji"
						use:contextMenuTrigger={openMenu(reaction)}
						use:emojiExplanationTrigger={explanationParams(reaction)}
						tabindex={reaction.bluemoji ? 0 : undefined}
					>
						{#if reaction.bluemoji && !unavailable.includes(reaction.bluemoji.uri)}
							<BluemojiMedia
								class="reaction-image"
								emoji={reaction.bluemoji}
								nameTitle={false}
								onunavailable={() => (unavailable = [...unavailable, reaction.bluemoji!.uri])}
							/>
						{:else}
							{labelOf(reaction)}
						{/if}
					</span>{:else}<button
						use:contextMenuTrigger={openMenu(reaction)}
						use:emojiExplanationTrigger={explanationParams(reaction)}
						class="reaction-emoji"
						class:active={reactedByViewer(reaction)}
						aria-pressed={reactedByViewer(reaction)}
						aria-label={m.reactWithAria({ emoji: labelOf(reaction) })}
						use:registerReactionButton={keyOf(reaction)}
						onclick={(event) => toggle(reaction.bluemoji ?? reaction.emoji, event.currentTarget)}
					>
						{#if reaction.bluemoji && !unavailable.includes(reaction.bluemoji.uri)}
							<BluemojiMedia
								class="reaction-image"
								emoji={reaction.bluemoji}
								nameTitle={false}
								onunavailable={() => (unavailable = [...unavailable, reaction.bluemoji!.uri])}
							/>
						{:else}
							{labelOf(reaction)}
						{/if}
					</button>{/if}
				{#if reaction.viewerReactionHidden}<span
						class="reaction-hidden-note"
						role="note"
						title={m.reactionOperatorHidden()}
						aria-label={m.reactionOperatorHidden()}><Icon name="warning" size={14} /></span
					>{/if}
				{#if showReactors && (reaction.reactors.length || isTrilinesHeart(reaction))}
					<div class="reaction-actors">
						{#if isTrilinesHeart(reaction)}<a
								class="reaction-avatar reaction-trilines"
								href={trilinesHref}
								target="_blank"
								rel="noopener"
								aria-label={m.trilinesLikedAria()}
								title={m.trilinesLikedTitle()}
								><img src="/trilinesat-favicon.png" alt="" width="28" height="28" /></a
							>{/if}
						{#each reaction.reactors as actor (actor.did)}
							<AvatarLink
								{actor}
								size="small"
								className="reaction-avatar"
								ariaLabel={m.viewProfileOfAria({
									name: actor.displayName ?? actor.handle,
								})}
								title={actor.displayName ?? actor.handle}
							/>
						{/each}
						{#if reaction.hasMoreReactors}<span
								class="reaction-more"
								aria-label={m.moreReactorsAria()}>…</span
							>{/if}
					</div>
				{/if}
			</div>
		{/each}
	</div>
{/if}

{#if !readOnly}<QuickEmojiPalette
		bind:open={pickerOpen}
		anchor={pickerAnchor}
		select={toggle}
		close={onpickerclose}
		suggest={suggestTarget}
	/>{/if}

{#if stamp}
	{#key stamp.id}
		<ReactionStamp
			emoji={stamp.emoji}
			bluemoji={stamp.bluemoji}
			left={stamp.left}
			top={stamp.top}
		/>
	{/key}
{/if}

{#if menu}
	<EmojiContextMenu
		label={labelOf(menu.reaction)}
		x={menu.x}
		y={menu.y}
		favorite={isFavorite(loadFavorites(), menuEmoji(menu.reaction))}
		canReport={Boolean($session) &&
			Boolean(menu.reaction.bluemoji) &&
			menu.reaction.bluemoji?.did !== $session?.did}
		muteTarget={$session && menu.reaction.bluemoji?.did !== $session.did
			? menu.reaction.bluemoji
			: undefined}
		message={menu.message}
		explanation={menu.reaction.bluemoji && menu.explanation
			? {
					emoji: menu.reaction.bluemoji,
					name: `:${displayEmojiName(menu.reaction.bluemoji.name)}:`,
					explanation: menu.explanation,
				}
			: undefined}
		onfavorite={toggleMenuFavorite}
		onreport={() => {
			if (menu?.reaction.bluemoji) reportEmoji = menu.reaction.bluemoji;
			menu = undefined;
		}}
		onreportexplanation={$session
			? () => {
					if (menu?.reaction.bluemoji) reportExplanation = menu.reaction.bluemoji;
					menu = undefined;
				}
			: undefined}
		ondetails={menu.reaction.bluemoji
			? () => {
					const emoji = menu?.reaction.bluemoji;
					const fallback = menu?.explanation;
					menu = undefined;
					if (emoji) emojiCardHost.open({ item: { emoji }, fallback });
				}
			: undefined}
		onclose={() => (menu = undefined)}
	/>
{/if}
{#if reportExplanation}
	<EmojiExplanationReportDialog
		emoji={reportExplanation}
		onclose={() => (reportExplanation = undefined)}
	/>
{/if}
{#if reportEmoji}
	<ReportDialog emoji={reportEmoji} onclose={() => (reportEmoji = undefined)} />
{/if}
