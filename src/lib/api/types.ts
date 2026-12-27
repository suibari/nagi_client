export type ActorView = {
	did: string;
	handle: string;
	displayName?: string;
	description?: string;
	avatar?: string;
	/** botたん本人か。PostView.isBot はこれと同じ判定の投稿単位版。 */
	isBot?: boolean;
	/** 超ポジティブLv（Bluesky と共通のカウンタ。100以上もそのまま表示する） */
	superPositiveLevel?: number;
	/**
	 * 現在の称号（Bluesky と共通）。次の日記が書かれるまで維持される。
	 * UI 言語で出し分けるので両方来る。
	 */
	currentTitle?: { ja: string; en: string };
	/**
	 * 「今日のゼンカツ部長」＝ 直前に閉じた日の botたん賞の受賞者。
	 * **毎日ひとりだけが持ち、1日で消える。** 累積は出さない。
	 * プロフィール取得の経路でだけ入る（フィードでは入らない）。
	 */
	zenkatsuChief?: boolean;
};
/** 固定 Bluemoji Lexicon に準拠したカスタム絵文字ビュー。 */
export type BluemojiFacetFormats = {
	$type: 'blue.moji.richtext.facet#formats_v0';
	png_128?: string;
	webp_128?: string;
	gif_128?: string;
	apng_128?: boolean;
	lottie?: boolean;
};
export type EmojiView = {
	uri: string;
	cid: string;
	did: string;
	name: string;
	alt?: string;
	url: string;
	mediaType: `image/${string}` | 'application/lottie+zip';
	/** 他クライアントでも本文内Bluemojiを描画できる、公式richtext facet用スナップショット。 */
	formats?: BluemojiFacetFormats;
	/** 運営が全体非表示にした絵文字（MOD-07）。 */
	operatorHidden?: boolean;
};
/** 解説の日英の文。 */
export type EmojiExplanationText = { ja: string; en: string };
/**
 * カスタム絵文字の解説（EMOJI-09・API-32）。同じ根拠から書いた2版で、short はホバー・長押し、
 * long はえもじずかんに出す。
 */
export type EmojiExplanationVersions = { short: EmojiExplanationText; long: EmojiExplanationText };
export type EmojiExplanationView = { uri: string } & EmojiExplanationVersions;
/** えもじずかんの1件（API-33）。回数や順位は持たない。解説の無い絵文字は explanation を省く。ずかんは長い版を出す。 */
export type EmojiGuideItem = { emoji: EmojiView; explanation?: EmojiExplanationVersions };
/** えもじずかんの応答（API-33）。recent は新しい順、popular は順位の無い並び。 */
export type EmojiGuideView = { recent: EmojiGuideItem[]; popular: EmojiGuideItem[] };
/**
 * えもじずかんの詳細の作者（API-40、AppView の EmojiAuthorView と対）。停止・凍結中は did と accountStatus だけ、
 * 削除済み・handle 未解決は did だけが返る。
 */
export type EmojiAuthorView = {
	did: string;
	handle?: string;
	displayName?: string;
	avatar?: string;
	accountStatus?: string;
};
/** えもじずかんの詳細1枚分（getEmojiCard、API-40）。similar は AppView の順のまま最大5個。 */
export type EmojiCardView = {
	emoji: EmojiView;
	author: EmojiAuthorView;
	explanation?: EmojiExplanationVersions;
	similar: EmojiGuideItem[];
};
/** えもじずかんのコメント1件（API-41、getEmojiComments#commentView）。 */
export type EmojiCommentView = {
	$type: 'com.suibari.nagi.getEmojiComments#commentView';
	uri: string;
	cid: string;
	author: Pick<ActorView, 'did' | 'handle' | 'displayName' | 'avatar' | 'isBot'>;
	text: string;
	langs?: string[];
	createdAt: string;
};
/** 区切りで置き換わった前の解説の版（API-41）。本文は getEmojiExplanationHistory で取る。 */
export type ReplacedEmojiExplanation = {
	cid: string;
	publishedAt: string;
	replacedAt: string;
	/** 運営が取り下げた版。開けない。 */
	withdrawn: boolean;
	/** 今と違う画像について書いた版。 */
	previousImage: boolean;
};
/** 「解説が更新されました」の区切り（API-41）。replaced は新しい順。 */
export type EmojiExplanationUpdateView = {
	$type: 'com.suibari.nagi.getEmojiComments#explanationUpdate';
	updatedAt: string;
	replaced: ReplacedEmojiExplanation[];
};
/** getEmojiComments の応答（API-41）。古い順。件数は持たない。 */
export type EmojiCommentsView = {
	items: (EmojiCommentView | EmojiExplanationUpdateView | { $type?: string })[];
	cursor?: string;
};
/** getEmojiExplanationHistory の応答（API-42）。withdrawn のときは short・long を持たない。 */
export type EmojiExplanationHistoryView = {
	uri: string;
	cid: string;
	withdrawn: boolean;
	previousImage: boolean;
} & Partial<EmojiExplanationVersions>;
/** 絵文字の意味検索（searchEmojis の semantic + includeUnicode）が返す Unicode 絵文字。 */
export type UnicodeEmojiView = {
	emoji: string;
	labelJa: string;
	labelEn: string;
};
/** ミュートした投稿・リアクション・絵文字（MOD-06）。設定画面の一覧の1件。 */
export type MutedContentView = {
	subjectType: ContentMuteType;
	subject: string;
	reactor?: ActorView;
	post?: { author: ActorView; text: string };
	emoji?: EmojiView;
	emojiName?: string;
	createdAt: string;
};
/** リアクションの通報で選ぶ送り手（API-16）。reactions は付けた絵文字。 */
export type ReactionSenderView = {
	actor: ActorView;
	reactions: { emoji: string; bluemoji?: EmojiView }[];
};
export type ReactionView = {
	emoji: string;
	bluemoji?: EmojiView;
	reactors: ActorView[];
	hasMoreReactors?: boolean;
	reactedByMe?: boolean;
	viewerReactionUri?: string;
	/** 自分のリアクションが、運営の判断で他の人に表示されていない（MOD-07）。 */
	viewerReactionHidden?: boolean;
};
export type AspectRatio = { width: number; height: number };
export type PostImage = {
	url: string;
	alt: string;
	contentWarning?: boolean;
	aspectRatio?: AspectRatio;
};
/** video.bsky.app が配信する HLS とサムネイル。 */
export type PostVideoView = {
	playlist: string;
	thumbnail: string;
	alt?: string;
	contentWarning?: boolean;
	aspectRatio?: AspectRatio;
};
export type Facet = { index: { byteStart: number; byteEnd: number }; features: unknown[] };
export type LinkCardView = { uri: string; title: string; description?: string; thumb?: string };
export type StrongRef = { uri: string; cid: string };
/** いまのbotたんのドット絵（UI-14）。image は data URL。 */
export type BotSpriteView = {
	id: number;
	status: string;
	/** 絵を描いたときの横浜の天気の区分。AppView が対応する前は届かない（UI-15）。 */
	weather?: 'sunny' | 'rainy' | 'snowy' | null;
	image: string;
	width: number;
	height: number;
	updatedAt: string;
};

export type NewsView = {
	uri: string;
	cid: string;
	articleId: string;
	url: string;
	title: string;
	sourceName?: string;
	sourceUrl?: string;
	/** OGP画像の配信元URL。画像本体はAppViewを経由せず直接読み込む。 */
	image?: string;
	publishedAt?: string;
	/** botたんのひとこと。ユーザーが追加した直後はまだ無く、空文字で届く。 */
	botComment: string;
	/** 自動モデレーションの札。付いていればカード全体を CW で伏せる。 */
	moderationLabels?: string[];
	lang: 'ja' | 'en';
	createdAt: string;
	indexedAt: string;
	reactions: ReactionView[];
	submittedBy?: ActorView;
	unavailable?: boolean;
	/**
	 * 話しやすさ 0〜4（専門知識なしで話せる・経験や好みにつながる・成功体験がなくても
	 * 答えられる・意見の正しさを争いにくい、の該当数）。右サイドバーの1件選定に使う。
	 */
	talkScore?: number;
};
/** 検索公開を選んだブログ投稿の、ビルド時に使う公開スナップショット。 */
export type IndexableBlog = {
	uri: string;
	text: string;
	createdAt: string;
	indexedAt: string;
	author: Pick<ActorView, 'did' | 'handle' | 'displayName' | 'avatar'>;
	/** 一覧の公開キャッシュから引くので、送り主も自分の反応も入らない絵文字だけ。 */
	reactions?: ReactionView[];
	/** document のタグ。返さない AppView では各 document から補う（BLOG-08）。 */
	tags?: string[];
};
export type NewsSubmissionPreview = {
	articleId: string;
	url: string;
	title: string;
	sourceName: string;
	sourceUrl: string;
	publishedAt?: string;
	image?: string;
};
export type NewsSubmissionState =
	'pending' | 'processing' | 'approved' | 'rejected' | 'failed' | 'cancelled';
export type NewsSubmissionItem = {
	uri: string;
	cid: string;
	url: string;
	title: string;
	status: NewsSubmissionState;
	reasonCode?: string;
	requestedAt: string;
	finishedAt?: string;
};
/** Bluesky に同時投稿したコピーへの参照。root は先頭、tail は分割の末尾、threadRoot は Bluesky 上のスレッドの先頭。 */
export type CrosspostRef = { root: StrongRef; tail: StrongRef; threadRoot: StrongRef };
export type PostView = {
	/** 閲覧者がこの投稿へ直接返信できない（返信できる人の制限、FEED-11）。 */
	replyDisabled?: boolean;
	uri: string;
	cid: string;
	/** Bluesky にもクロスポストした投稿。AppView は閲覧者にかかわらず返す（API-26）。 */
	crossposted?: boolean;
	/** Bluesky に同時投稿したコピー。AppView は作者本人にだけ返す。 */
	crosspost?: CrosspostRef;
	author: ActorView;
	text: string;
	facets?: Facet[];
	contentWarning?: { byteStart: number; byteEnd: number };
	langs?: string[];
	selfLabels?: string[];
	moderationLabels?: string[];
	createdAt: string;
	indexedAt: string;
	reply?: { root: StrongRef; parent: StrongRef };
	images?: PostImage[];
	video?: PostVideoView;
	linkCards?: LinkCardView[];
	quote?:
		| { kind: 'post'; post: PostView }
		| { kind: 'news'; news: NewsView }
		| { kind: 'radio'; radio: RadioQuoteView };
	reactions: ReactionView[];
	isBot: boolean;
	isAffirmation: boolean;
	cwRestricted?: boolean;
	/** このレコード自身のこっそり値。新規データではスレッドルートだけが持つ。 */
	kossori?: boolean;
	/** ルート投稿から解決した、スレッド全体の有効なこっそり状態。 */
	threadKossori?: boolean;
	/**
	 * ブログとして書かれた投稿。本文先頭の見出しをタイトル、1枚目の画像を
	 * ヘッダーとして記事の体裁で描画する。先頭が見出しなだけの通常投稿と
	 * 区別するために、推測ではなくレコードの値をそのまま使う。
	 */
	article?: boolean;
	/**
	 * TriLinesAt の3行日記（URI は com.suibari.trilinesat.diary）。行の画像は images の添字で指す。
	 * 本文の text は行を改行でつないだもので、検索・翻訳用。表示はこちらを使う。
	 */
	trilines?: {
		lines: { text: string; imageIndex?: number }[];
		/** TriLinesAtでこの日記に♡が付いているか（API-25）。数は返らない。 */
		liked?: boolean;
	};
	/** 投稿後に編集された（AppView が cid 変化を観測した）か。UI の「編集済み」バッジ用。 */
	edited?: boolean;
	deleted?: boolean;
	/** account-inactive は投稿者のアカウントが停止・凍結中（API-07）。 */
	unavailableReason?:
		'moderation-policy' | 'processing-failed' | 'operator-hidden' | 'account-inactive';
	/** 自分の投稿が、運営の判断で他の人に表示されていない（MOD-07）。 */
	operatorHidden?: boolean;
	/** Client-only state; never returned by the AppView API. */
	optimisticState?: 'sending' | 'indexing';
	/** Client-only stable DOM key used while an optimistic post changes URI/CID. */
	optimisticKey?: string;
};
export type BotReplyState = 'pending' | 'processing' | 'posted' | 'failed';
/**
 * 会話グループ化ビュー。共有TL(group モード)でのみ付き、1スレッドを
 * 「ルート + 最新数件のバブル」に畳んで表示する。bot返信もバブルとして時刻順に含む。
 */
/** 会話グループ内の1バブル。depth はルートからの返信ホップ数(root=0, 直リプ=1, ...)。 */
export type ConversationBubble = { post: PostView; depth: number };
export type ConversationView = {
	/** スレッドルートURI。dedup/マージ/DOMキーの安定キー。 */
	threadRootUri: string;
	/** スレッドの起点。常に先頭に表示する。 */
	root: PostView;
	/** ルート以降の共有可視バブル（時刻昇順・bot返信含む・最大3件・深さ付き）。 */
	bubbles: ConversationBubble[];
	/** ルートと最新群の間に畳まれた件数。0 なら区切りを出さない。 */
	hiddenCount: number;
	/** 共有可視バブルの総数（root 含む）。1 なら単独投稿。 */
	totalCount: number;
	/** 代表(最新の人間投稿)が botたんの返信を待っている状態。返信 indexed 済みなら付かない。 */
	awaitingBotReply?: 'pending' | 'processing' | 'failed';
};
export type FeedItem = PostView & {
	replyParent?: PostView;
	botReply?: PostView;
	botReplyState?: BotReplyState;
	/** group モード時のみ。会話ブロックとして描画するためのデータ。 */
	conversation?: ConversationView;
};
export type Page<T> = { items: T[]; cursor?: string; hasMore: boolean; botActor?: ActorView };
export type TimelinePage = Page<FeedItem>;
/**
 * 位置（since）から取得した時系列（API-30）。items は位置より新しいカードの古い順、
 * trailing は位置以前のカードの新しい順。cursor と hasMore は trailing より古い続き。
 */
export type SincePage = Page<FeedItem> & {
	newerCursor?: string;
	hasNewer: boolean;
	trailing: FeedItem[];
};
/** 本人だけが取得できる、ホームに表示するユーザーの非公開一覧。 */
export type PrivateListView = { members: ActorView[]; limit: 200 };
/** Bluesky の過去投稿から作った感情グラフの点（API-23）。本文は無い。 */
export type BlueskyMoodView = {
	uri: string;
	date: string;
	createdAt: string;
	valence: number;
	source: 'bluesky';
};
/** Bluesky 過去投稿の取り込みの状態（API-22、com.suibari.nagi.getBlueskyMoodImport#status）。 */
export type BlueskyMoodImportState =
	'none' | 'queued' | 'scoring' | 'done' | 'insufficient' | 'failed' | 'canceled';
export type BlueskyMoodImportError =
	'too_few_posts' | 'actor_unavailable' | 'fetch_failed' | 'expired';
export type BlueskyMoodImportView = {
	state: BlueskyMoodImportState;
	requestedAt?: string;
	finishedAt?: string;
	/** 対象期間（datetime）。取得が済んでから。 */
	windowStart?: string;
	windowEnd?: string;
	postCount: number;
	scoredCount: number;
	moodCount: number;
	/** queued / scoring のとき、前に待っている人数。 */
	queuePosition?: number;
	/** insufficient / failed の理由。未知の値も来うる。 */
	error?: BlueskyMoodImportError | (string & {});
	/** これより前は開始を受け付けない（前回の開始から1時間）。 */
	retryAfter?: string;
};
export type BookmarkSubjectType = 'post' | 'news' | 'diary';
export type BookmarkFolderView = {
	id: string;
	name: string;
	isDefault: boolean;
	count: number;
	createdAt: string;
	updatedAt: string;
};
export type BookmarkFoldersView = {
	folders: BookmarkFolderView[];
	folderLimit: number;
	bookmarkLimit: number;
	lastFolderId?: string;
	lastFolderUpdatedAt?: string;
};
export type BookmarkStateView = { subjectUri: string; folderId?: string; createdAt?: string };
export type BookmarkItemView = {
	id: string;
	folderId: string;
	subjectUri: string;
	createdAt: string;
	content:
		| { kind: 'post'; post: PostView }
		| { kind: 'news'; news: NewsView }
		| { kind: 'diary'; diary: DiaryView }
		| { kind: 'unavailable'; subjectType: BookmarkSubjectType; subjectUri: string };
};
export type BookmarksPage = {
	items: BookmarkItemView[];
	cursor?: string;
	hasMore: boolean;
	botActor?: ActorView;
};
/**
 * 全肯定ニュースの「動的枠」。関心ジャンルが近い記事を items とは別枠で受け取る。
 * items は時系列のままなので、未読判定（items[0] が最新）はこの追加に影響されない。
 */
export type RecommendedNewsView = NewsView & {
	/** 「おすすめの理由：〜」に出す関心ジャンル。keyword は移行中の旧APIとの互換用。 */
	reason?: { genre?: string; keyword?: string };
};
export type NewsPage = Page<NewsView> & {
	recommended?: RecommendedNewsView[];
};
export type ProfileFeedFilter = 'posts' | 'replies' | 'media' | 'reactions';
export type ProfileDetail = ActorView & {
	postCount: number;
	/** 当日だけ true。非公開の生年月日・生年・月日は返らない。 */
	isBirthday?: boolean;
	firstPostAt?: string;
	joinedAt?: string;
	/** botたんの自動分析コメント。閲覧者の言語に合わせた本文（無ければ undefined）。 */
	comment?: string;
	/**
	 * 名刺カード用の短いひとこと。閲覧者の言語に合わせた本文。
	 * 分析が v1 プロンプト時代のままの相手では付かないので、名刺側は comment から詰める。
	 */
	tagline?: string;
	/** 名刺カードに載せる、ユーザーを表すハッシュタグ3つ（'#' は含まない）。 */
	tags?: string[];
	/** プロフィールUIに表示する興味テーマの候補。表示側で3件をランダム選出する。 */
	interestKeywords?: string[];
	/** 名刺の更新日（= 分析の更新日時）。 */
	cardUpdatedAt?: string;
	/** 本人がシェアしている最新のふりかえりの年（SEASON-07）。 */
	sharedWrappedYear?: number;
	/** 使っている姉妹アプリ（PROFILE-13）。旧 AppView は返さない。 */
	apps?: ProfileAppSummary[];
};
/** 文字列だけなら、どの言語でも同じものを出す。 */
export type LocalizedText = string | { ja: string; en: string };
export type ProfileAppSummary = {
	id: string;
	name: LocalizedText;
	/** 公式サイト。特定のサービスに限らないものには無い。 */
	url?: string;
	/** AppView の origin からの相対パス。 */
	icon: string;
	/** 見た目の名前（PROFILE-19）。このクライアントが知らない値も届く。 */
	look?: string;
};
/** アプリごとの表示の設定。本人にだけ返る（PROFILE-15・PROFILE-17）。 */
export type ProfileAppChoice = ProfileAppSummary & {
	description: LocalizedText;
	shown: boolean;
	/** ほかの開発元のアプリ。 */
	optional?: true;
};
export type ProfileAppItem = {
	label?: LocalizedText;
	text: LocalizedText;
	/** 下に小さく添える1行。 */
	detail?: LocalizedText;
	note?: LocalizedText;
	image?: { url: string; alt: string };
	href?: string;
};
/** ⚠ nagi-lexicon の ProfileAppContent と対。アプリの種類に依らない部品で表す（API-27）。 */
export type ProfileAppContent = {
	href?: string;
	/** Nagi の中でも読める3行日記の URI（PROFILE-14）。 */
	diaryUri?: string;
	/** url が無ければ持ち主のアバターで補う。 */
	avatar?: { name: string; url?: string };
	title?: LocalizedText;
	note?: LocalizedText;
	caption?: LocalizedText;
	/** 曲のジャケット。見つからない曲では 404 になる（PROFILE-16）。 */
	jacket?: string;
	/** label は読み上げ用。 */
	lead?: { label: LocalizedText; text: LocalizedText };
	body?: { label: LocalizedText; text: LocalizedText };
	items?: ProfileAppItem[];
	layout?: 'grid';
	link?: { text: LocalizedText; url: string };
};
export type ProfileAppView = ProfileAppSummary & {
	usedAt?: string;
	content?: ProfileAppContent;
};
export type ProfileNewsReactionItem = { kind: 'news'; news: NewsView };
/**
 * こっそり投稿に対するリアクション。作者も本文も辿れないので、リアクションタブでは
 * 中身の代わりにこれが返る。黙って消すと「押したはずのものが無い」になるため、
 * 時系列の位置は保ったままプレースホルダとして描く。
 */
export type ProfileKossoriReactionItem = {
	kind: 'kossori';
	reactionUri: string;
	reactedAt: string;
	/** 元投稿を伏せたまま、本人が押したリアクションだけを表示する。 */
	emoji: string;
	bluemoji?: EmojiView;
};
export type ProfileFeedItem = FeedItem | ProfileNewsReactionItem | ProfileKossoriReactionItem;
export type ProfilePage = { profile: ProfileDetail; feed: Page<FeedItem> };
export type ProfileReactionPage = {
	profile: ProfileDetail;
	feed: Page<ProfileFeedItem>;
};
export type ThreadView = {
	post: FeedItem;
	replies: FeedItem[];
	botActor?: ActorView;
};
/** botたんが書いた1日分の日記。ポストではないのでタイムラインには出ない。 */
export type DiaryView = {
	uri: string;
	cid: string;
	/** 日記の対象ユーザーの DID。 */
	subject: string;
	/** "YYYY-MM-DD"（本人のローカル日付） */
	date: string;
	text: string;
	titleJa?: string;
	titleEn?: string;
	/** 日記生成の材料にした、返信を含むNagiポスト数。 */
	postCount?: number;
	/** その日のリアクション・返信・引用で、本人から多く関わった相手（最大10人）。 */
	involvedActors?: ActorView[];
	/** 11人目以降の関わった相手がいる。 */
	involvedActorsHasMore?: boolean;
	langs?: string[];
	createdAt: string;
	indexedAt: string;
};
/**
 * 感情グラフの点1つ（投稿1件）。getDiaries の期間指定に moods を付けたときだけ返る。
 * 気分が読み取れた投稿だけで、中立（告知・事実共有など）は含まない。
 */
export type DiaryMoodView = {
	uri: string;
	/** その投稿が入る日記の日付。前日22時の直後〜当日22時で区切る（日記と同じ）。 */
	date: string;
	createdAt: string;
	/** -5（深く落ち込んでいる）〜 +5（最高に嬉しい）。0 は含まない。本人が直していればその値。 */
	valence: number;
	/** 本人が setPostMood で直した値なら true。 */
	edited?: boolean;
	/**
	 * 点の由来（DIARY-10）。AppView の moods には付かない。getDiaries の blueskyMoods（API-23）を
	 * クライアントで同じ配列へ混ぜるときに "bluesky" を付ける。そのとき uri は app.bsky.feed.post で text は空。
	 */
	source?: 'bluesky';
	/** 本文の冒頭（最大200字）。 */
	text: string;
	selfLabels?: string[];
	moderationLabels?: string[];
};
export type DiaryPage = {
	items: DiaryView[];
	cursor?: string;
	hasMore: boolean;
	/** moods を要求したときだけ。 */
	moods?: DiaryMoodView[];
	/** moods と blueskyMoods を要求したときだけ（API-23）。Bluesky の過去投稿から作った点。 */
	blueskyMoods?: BlueskyMoodView[];
	/** 期間内でまだ採点されていない投稿の数（導入直後のバックフィル中）。 */
	moodPending?: number;
	/**
	 * moods の date を切ったタイムゾーン（IANA 名）。期間の最後の日の値。
	 * 端末のタイムゾーンと違うことがあるので、1日の中の位置はこれで計算する。
	 */
	moodTimezone?: string;
	/** 区切りの時刻（期間の最後の日の値）。旧 AppView は返さない（22時）。 */
	moodDayStartHour?: number;
	/**
	 * 点のある日ごとの窓。期間の途中で区切りの設定が変わることがあるので日ごとに持つ。
	 * 旧 AppView は返さない（moodTimezone と moodDayStartHour から計算する）。
	 */
	moodDayWindows?: {
		date: string;
		/** この瞬間は含まない。 */
		start: string;
		/** この瞬間までを含む。 */
		end: string;
		timezone: string;
		startHour: number;
	}[];
};

/** 本人専用の「botたんラジオ」。現在の放送枠だけ取得できる。 */
export type RadioTrack = {
	slotKey: string;
	title: string;
	artist: string;
	comment: string;
	commentJa?: string;
	commentEn?: string;
	/** 新APIの曲ページとジャケット。旧APIとの併用期間は省略可能。 */
	songUrl?: string;
	thumbnailUrl?: string;
	videoId?: string;
	publishedAt: string;
	sourceUrl?: string;
};
/**
 * ポストが引用したbotたんラジオの1回（com.suibari.nagi.radio）。中身は AppView が本人の
 * 放送履歴から引く。公開をやめた・放送が見つからないときは unavailable だけが立つ。
 */
export type RadioQuoteView = {
	uri: string;
	cid: string;
	slotKey: string;
	title: string;
	artist: string;
	commentJa?: string;
	commentEn?: string;
	songUrl?: string;
	thumbnailUrl?: string;
	publishedAt: string;
	unavailable?: boolean;
};
/** おるすばんbotたん（API-49）。別枠は diary・creative、本枠は main。 */
export type HomeDigestSection = 'diary' | 'creative' | 'main';
export type HomeDigestItem = {
	section: HomeDigestSection;
	/** 代表の投稿。 */
	uri: string;
	postCount: number;
	authorCount: number;
	/** 重い話を含む。post は無く、author だけが届く。 */
	heavy: boolean;
	rare: boolean;
	post?: FeedItem;
	author?: ActorView;
	/** botたんの1文（日本語だけ）。作れなかった件には無い（FEED-35）。 */
	summary?: string;
};
export type HomeDigest = {
	digestId: string;
	coveredFrom: string;
	/** ackHomeDigest にそのまま送る。まとめの時刻にも使う（最新の投稿の時刻）。 */
	coveredUntil: string;
	items: HomeDigestItem[];
};
export type HomeDigestResponse = { digest?: HomeDigest };
export type RadioTrackResponse = { track?: RadioTrack; hasUnread: boolean; unreadSlotKey?: string };
export type RadioHistoryResponse = {
	tracks: RadioTrack[];
	cursor?: string;
	unreadSlotKey?: string;
};

/**
 * 自分年表の1件。
 *
 * **固定文言の kind（nagi_joined など）は、サーバが ja/en を作らない。** ラベルは
 * $lib/chronicle/chronicle.ts が i18n から引くので、いま選んでいる言語に追従する。
 * titleJa/titleEn が入るのは LLM が書いた highlight と news_context だけ。
 */
export type ChronicleEventKind =
	| 'nagi_joined'
	| 'bot_met'
	| 'first_card_ur'
	| 'first_card_aar'
	| 'anniversary_card'
	/** 日記から抜いたその月の出来事。**年表の主役。** */
	| 'highlight'
	/** そのころ世の中では。月ごとに1件で全員共通。まとめの下に紐づけて出す。 */
	| 'news_context';
export type ChronicleEventView = {
	/** 決定論的に導出した安定キー。keyed each と、ページをまたいだ重複排除に使う。 */
	id: string;
	kind: ChronicleEventKind;
	/** "YYYY-MM-DD"。JST 4:00 始まりで丸めてある。 */
	date: string;
	titleJa?: string;
	titleEn?: string;
	detailJa?: string;
	detailEn?: string;
	/** highlight の由来。/diary?date= へ飛ばす。 */
	diaryDate?: string;
	/** anniversary_card / first_card_* のとき。 */
	card?: CardView;
	/** news_context のとき。 */
	news?: NewsView;
};
export type ChronicleReadYear = { year: number; revision: string };

export type ChroniclePage = {
	/** 古いAppViewとの移行互換性のため省略可能。 */
	year?: number;
	revision?: string;
	items: ChronicleEventView[];
	/** 次に返す年（"2025"）。これ以上さかのぼれないときは省略する。 */
	cursor?: string;
	hasMore: boolean;
};
export type NotificationView = {
	id: string;
	/** 'analysis' は名刺（自動分析）の更新。actor は常に botたん、post も diary も付かない。 */
	/** 'gift' はおすそわけボードに置いたカードが届いた。actor は受け取った人、cardSubject にカードが入る。 */
	/** 'emoji' は依頼した絵文字の生成が終わった（失敗も含む）。actor は常に botたん。 */
	/** 'chronicle' は年表に週のトピックが載った。actor は常に botたん、post も diary も付かない。 */
	/** 'mood' は始めたばかりの人の最初の気持ちが感情グラフに載った。actor は常に botたん。 */
	/** 'advent' はアドベントカレンダーのカードに選ばれた。reasonUri の末尾が日付（at://did/advent/2026-12-03）。 */
	/** 'cardCandidate' は名刺の候補ができた（NOTIFY-18）。actor は常に botたん、businessCardCandidate に候補が入る。 */
	type:
		| 'reply'
		| 'reaction'
		| 'mention'
		| 'diary'
		| 'analysis'
		| 'gift'
		| 'emoji'
		| 'chronicle'
		| 'mood'
		| 'advent'
		| 'cardCandidate';
	actor: ActorView;
	post?: PostView;
	/** type が 'diary' のときの日記本体。post は付かない。 */
	diary?: DiaryView;
	/** type が 'reaction' のときの、押された絵文字。まとめた通知では最後に押された1つ。 */
	reaction?: { emoji: string; bluemoji?: EmojiView };
	/**
	 * type が 'reaction' のときの、まとめた絵文字すべて（押された順）。
	 * AppView は同じ相手・同じ対象への反応を、最初の反応から5分間で1件にまとめる。
	 * これを返さない古い AppView では reaction だけを使う。
	 */
	reactions?: { emoji: string; bluemoji?: EmojiView }[];
	/**
	 * subject がゼンカツの提出・ドローの控えのときの中身。
	 * どちらも投稿ではないので post には入らない。これが無いと
	 * 「リアクションされた」とだけ出て、何にされたのか分からなくなる。
	 */
	cardSubject?: NotificationCardSubject;
	/** type が 'cardCandidate' のときの候補。 */
	businessCardCandidate?: BusinessCardCandidateView;
	subjectUri: string;
	reasonUri: string;
	createdAt: string;
	readAt?: string;
};
/** 名刺の候補の、1言語ぶんの中身。 */
export type BusinessCardCandidateText = {
	/** botたんのひとこと。 */
	comment: string;
	/** 名刺の紹介文。無ければ comment から詰める。 */
	tagline?: string;
	/** '#' を含まないハッシュタグ。 */
	tags: string[];
};
/** 名刺の候補（API-46）。本人が選ぶまでプロフィールには出ない。1人1件（最新だけ）。 */
export type BusinessCardCandidateView = {
	/** putPreferences の acceptBusinessCardCandidate に渡す。 */
	id: string;
	createdAt: string;
	ja: BusinessCardCandidateText;
	en: BusinessCardCandidateText;
};
/** 通知が指している、全肯定カードまわりの対象。 */
export type NotificationCardSubject = {
	uri: string;
	/** gift はおすそわけボードのカードが届いた通知。cards に届いた1枚が入る。 */
	type: 'cardGet' | 'zenkatsu' | 'gift';
	/** type=zenkatsu のとき。 */
	themeJa?: string;
	themeEn?: string;
	/** 出した札、または引いた1枚。 */
	cards: CardView[];
};
export type SearchActorsResult = { actors: ActorView[] };
/** 既存ハッシュタグの候補。tag は正規形（# を除いた小文字）、count はそのタグの投稿数。 */
export type TagSuggestionView = { tag: string; count?: number };
export type SearchTagsResult = { tags: TagSuggestionView[] };
/** ミュート対象の種別。actor は相手の DID、tag はハッシュタグ（# を除いた小文字）を指す。 */
/**
 * post・reaction・emoji は、通報時にミュートを選んだもの（MOD-06）。
 * reaction の対象は "<送り手DID> <投稿URI>"。
 */
export type MuteSubjectType = 'actor' | 'tag' | 'post' | 'reaction' | 'emoji';
export type ContentMuteType = 'post' | 'reaction' | 'emoji';
/** 自分のミュート一覧。AppView は本人のリクエストにしか返さない。 */
export type MutesView = { actors: ActorView[]; tags: string[]; contents?: MutedContentView[] };

// ---------------------------------------------------------------------------
// 端末をまたいで同期する設定（既読位置・お気に入り絵文字）
// ---------------------------------------------------------------------------
/**
 * 既読位置を同期するセクション。既読位置はセクションごとに1つ。
 * bot / community / list / channels は廃止した my Nagi のもので、サーバー互換のため型に残す。
 */
export type ReadPositionSection = 'bot' | 'community' | 'list' | 'channels' | 'news';
/** 「ここまで読んだ」位置。新旧は (indexedAt, uri) の辞書順で比較する。 */
export type RemoteReadPosition = { section: ReadPositionSection; indexedAt: string; uri: string };
/** お気に入り絵文字1つ。localStorage の ReactionChoice と同じ形をそのまま預ける。 */
export type EmojiFavorite =
	{ kind: 'unicode'; emoji: string } | { kind: 'custom'; emoji: EmojiView };
/**
 * フィードのタブ1枚の種別。
 * list / custom は「入れ物」で、どれを指すかは source が持つ（list はいまホームだけ、
 * custom はいま全肯定だけ）。将来ユーザーが定義したカスタムフィードも custom に入る。
 */
export type FeedTabKind = 'list' | 'global' | 'custom' | 'hashtag' | 'search' | 'bsky';
/** list / custom が指す組み込みの中身。 */
/** bsky の following は Bluesky のホームタイムライン（フォロー中）で、uri の代わりにこれで指す。 */
export type FeedTabSource = 'home' | 'recommended' | 'following';
/**
 * フィードのタブ1枚。種別ごとの union にせずフラットに持つのは、lexicon で
 * タグ付き union を表しづらく、将来の種別追加を optional の追加で吸収したいため。
 */
export type FeedTab = {
	id: string;
	kind: FeedTabKind;
	/** kind が list / custom のときの参照先（list=home, custom=recommended）。 */
	source?: FeedTabSource;
	/** kind==='search' は自由文の保存クエリ、kind==='hashtag' はタグ（# を除いた小文字）。 */
	query?: string;
	/** kind==='bsky' のときの app.bsky.feed.generator の AT-URI。 */
	uri?: string;
	/** 表示名のスナップショット。権威は query / uri 側で、これは初回描画用。 */
	label?: string;
};
export type PreferencesView = {
	/** 年ごとの既読内容ハッシュ。 */
	chronicleReadYears?: ChronicleReadYear[];
	/** 今年のアドカレの既読。旧 AppView は返さない。 */
	adventRead?: AdventReadState;
	/** ふりかえり・初凪の既読（見た年）。旧 AppView は返さない。 */
	seasonalSeen?: SeasonalSeen[];
	/** 閉じたお知らせの id（UI-20）。旧 AppView は返さない。 */
	announcementsClosed?: string[];
	/** 本人のふりかえりの結果ができている年。未読の点はこれがあるときだけ出す（SEASON-06）。 */
	wrappedReadyYear?: number;
	readPositions: RemoteReadPosition[];
	emojiFavorites: EmojiFavorite[];
	/** 省略＝このアカウントのお気に入りがまだ一度も同期されていない（初回同期の合図）。 */
	emojiFavoritesUpdatedAt?: string;
	feedTabs: FeedTab[];
	/** 省略＝まだ一度もタブをカスタムしていない。クライアントは既定タブを使う。 */
	feedTabsUpdatedAt?: string;
	/** お気に入りタグ（# なし小文字、表示順）。旧 AppView は返さない。 */
	tagFavorites?: string[];
	/** 省略＝このアカウントのお気に入りタグがまだ一度も同期されていない。 */
	tagFavoritesUpdatedAt?: string;
	/** botたんからの返信確率（0〜100%）。 */
	replyFreq?: number;
	/** 通常の返事の長さ（PROFILE-02）。旧 AppView は返さない＝normal として扱う。 */
	replyLength?: NagiReplyLength;
	/** 省略＝未設定。botたんは表示名で呼ぶ。 */
	preferredName?: string;
	languagePreferences?: SyncedLanguagePreferences;
	languagePreferencesUpdatedAt?: string;
	moderationPreferences?: SyncedModerationPreferences;
	moderationPreferencesUpdatedAt?: string;
	/** 省略＝まだ一度も保存していない（すべて既定）。旧 AppView も返さない。 */
	notificationPreferences?: NotificationPreferences;
	notificationPreferencesUpdatedAt?: string;
	lastBookmarkFolderId?: string;
	lastBookmarkFolderUpdatedAt?: string;
	/**
	 * 年齢確認の状態。本人にだけ返る（他人の分は引けない）。
	 * declared が false なら未申告＝未成年扱い。
	 */
	ageAssurance?: {
		isAdult: boolean;
		declared: boolean;
		/** 申告済みなら本人が確認できるよう返る。改定前からの既存ユーザーは未申告なので省略。 */
		birthDate?: string;
	};
	/** 日記の1日の区切り。旧 AppView は返さない（そのときは設定画面に項目を出さない）。 */
	diaryDay?: DiaryDayPreferences;
	/** 使っているアプリを表示するか（PROFILE-15）。旧 AppView は返さない。 */
	showProfileApps?: boolean;
	/** アプリごとの表示の設定（API-28）。旧 AppView は返さない。 */
	profileAppChoices?: ProfileAppChoice[];
	/** 本人が止められる機能の状態（API-44）。旧 AppView は返さない＝すべて使う。 */
	featureSwitches?: Partial<FeatureSwitches>;
	/** まだ選んでいない名刺の候補（API-46）。止めているとき・候補が無いとき・旧 AppView では付かない。 */
	businessCardCandidate?: BusinessCardCandidateView;
};
/** 本人が止められる機能の名前（API-44）。AppView の NAGI_FEATURE_SWITCHES と同じ。 */
export type NagiFeatureSwitch =
	| 'activityAnalysis'
	| 'drawingGift'
	| 'postAssist'
	| 'autoReaction'
	| 'radio'
	| 'spacesBadge'
	| 'videoSelection'
	| 'businessCard'
	/** おるすばんbotたん（PROFILE-26）。 */
	| 'homeDigest';
/** true＝使う。 */
export type FeatureSwitches = Record<NagiFeatureSwitch, boolean>;
/** 日記の「1日」を決める設定。AppView の本人用の設定にだけあり、公開されない。 */
export type DiaryDayPreferences = {
	/** Nagi を開いたときに送ったこの端末（または別の端末）のタイムゾーン。 */
	detectedTimezone?: string;
	/** 本人が選んだタイムゾーン。あれば自動より優先する。 */
	manualTimezone?: string;
	/** 本人が選んだ区切りの時刻（18〜23, 0〜6）。 */
	startHour: number;
	/** 今開いている日に使っている設定。effectiveFrom はその設定が有効になった日。 */
	current: { timezone: string; startHour: number; effectiveFrom?: string };
	/** まだ有効になっていない変更。effectiveFrom の日の日記から反映される。 */
	pending?: { timezone: string; startHour: number; effectiveFrom: string };
};
export type SyncedLanguagePreferences = {
	post: string;
	translation: string;
	provider: 'kagi' | 'deepl' | 'google';
	autoTranslate: boolean;
};
export type SyncedModerationPreferences = {
	automatic: 'warn' | 'hide' | 'ignore';
	selfAi: 'warn' | 'hide' | 'ignore';
	selfNsfw: 'warn' | 'hide' | 'ignore';
};
/**
 * 通知設定のカテゴリ。⚠ nagi-lexicon の NOTIFICATION_PREFERENCE_CATEGORIES と対。
 * botInteraction は「botたんからの返信・メンション・リアクション」。人からの同じ種別とは別に扱う。
 */
export type NotificationPreferenceCategory =
	| 'reply'
	| 'mention'
	| 'reaction'
	| 'botInteraction'
	| 'diary'
	| 'analysis'
	| 'chronicle'
	| 'mood'
	| 'gift'
	/** 季節の特別なお知らせ（アドベントカレンダーなど期間限定の催し）。複数の通知種別を束ねる。 */
	| 'seasonal'
	/** Nagiからのお知らせ（NOTIFY-13）。Push だけで、list は使わない。 */
	| 'announcement'
	/** おるすばんbotたんのまとめ（NOTIFY-19）。Push だけで、list は使わない。 */
	| 'homeDigest'
	/** Bluesky の通知の Push（NOTIFY-08）。未設定は無効で、list は使わない。 */
	| 'blueskyReply'
	| 'blueskyMention'
	| 'blueskyQuote'
	| 'blueskyLike'
	| 'blueskyRepost'
	| 'blueskyFollow';
/** Bluesky の app.bsky.notification.defs#preference と同じ形。list=通知欄、push=プッシュ通知。 */
export type NotificationPreference = { list: boolean; push: boolean };
/** 省略したカテゴリは list / push とも true。Bluesky のカテゴリだけは false。 */
export type NotificationPreferences = Partial<
	Record<NotificationPreferenceCategory, NotificationPreference>
>;
export type PutPreferencesInput = {
	/** この端末のタイムゾーン（IANA 名）。手動で選んでいる間は送らない。 */
	detectedTimezone?: string;
	/** 日記の1日の区切り。timezone: null で自動に戻す。送った項目だけを変える。 */
	diaryDay?: { timezone?: string | null; startHour?: number };
	/** 表示した年のハッシュ。現在の内容と一致する版だけ保存される。 */
	chronicleReadYears?: ChronicleReadYear[];
	/** 送った項目だけを進める。既読の日は戻らず、開封済みの日は消えない。 */
	adventRead?: { year: number; lastSeenDay?: number; openedDay?: number };
	/** 見た季節イベント。既読に足すだけで、未読へは戻せない。 */
	seasonalSeen?: SeasonalSeen[];
	/** 閉じたお知らせの id。足すだけで、開いた状態へは戻せない。 */
	announcementsClosed?: string[];
	readPositions?: RemoteReadPosition[];
	emojiFavorites?: EmojiFavorite[];
	/** emojiFavorites を送るときは必須。保存済みより古ければサーバは書き込まない。 */
	emojiFavoritesUpdatedAt?: string;
	feedTabs?: FeedTab[];
	/** feedTabs を送るときは必須。保存済みより古ければサーバは書き込まない。 */
	feedTabsUpdatedAt?: string;
	tagFavorites?: string[];
	/** tagFavorites を送るときは必須。保存済みより古ければサーバは書き込まない。 */
	tagFavoritesUpdatedAt?: string;
	/** botたんからの返信確率（0〜100%）。送らなければ変更しない。 */
	replyFreq?: number;
	/** 通常の返事の長さ。送らなければ変更しない。 */
	replyLength?: NagiReplyLength;
	/**
	 * botたんに呼んでほしい名前。空文字で登録を解除して表示名に戻す。
	 * 送らなければ変更しない。他の項目と違い後勝ちで、updatedAt は不要。
	 */
	preferredName?: string;
	languagePreferences?: SyncedLanguagePreferences;
	languagePreferencesUpdatedAt?: string;
	moderationPreferences?: SyncedModerationPreferences;
	moderationPreferencesUpdatedAt?: string;
	/** 全カテゴリ分を丸ごと置き換える。 */
	notificationPreferences?: NotificationPreferences;
	/** notificationPreferences を送るときは必須。保存済みより古ければサーバは書き込まない。 */
	notificationPreferencesUpdatedAt?: string;
	lastBookmarkFolderId?: string | null;
	lastBookmarkFolderUpdatedAt?: string;
	/**
	 * 生年月日の申告（YYYY-MM-DD）。設定できるのは1度だけで、2度目は 409 になる。
	 */
	birthDate?: string;
	/** 送らなければ変更しない（PROFILE-15）。 */
	showProfileApps?: boolean;
	/** 1アプリだけ出す・止める。ほかのアプリの状態は変わらない（API-28）。 */
	profileAppChoice?: { id: string; shown: boolean };
	/** 送った機能だけを変える（API-44）。 */
	featureSwitches?: Partial<FeatureSwitches>;
	/** 名刺の候補を「これにする」（API-46）。置き換わっていれば 409 card_candidate_replaced。 */
	acceptBusinessCardCandidate?: string;
};

export type DraftLinkCard = { uri: string; title: string; description?: string };
export type DraftContent = {
	articleTitle?: string;
	articleTags?: string[];
	text: string;
	mentions: Array<{ start: number; end: number; did: string; handle: string }>;
	emojis: Array<{ start: number; end: number; uri: string }>;
	linkCards: Array<DraftLinkCard & { thumb?: DraftBlobRef }>;
	dismissedUrls: string[];
	quoteUri?: string;
	/** 保存先が自分の PDS の人の下書きだけが持つ（POST-14）。AppView の下書きは blob を持てない。 */
	images?: DraftImageRef[];
};
export type DraftBlobRef = {
	$type: 'blob';
	ref: { $link: string };
	mimeType: string;
	size: number;
};
export type DraftImageRef = {
	image: DraftBlobRef;
	alt: string;
	contentWarning?: true;
	aspectRatio?: { width: number; height: number };
};
export type DraftView = DraftContent & { id: string; createdAt: string; updatedAt: string };
export type DraftSummary = {
	articleTitle?: string;
	articleTags?: string[];
	id: string;
	text: string;
	linkCardCount: number;
	createdAt: string;
	updatedAt: string;
};
export type DraftsView = { drafts: DraftSummary[]; limit: number };

// ---------------------------------------------------------------------------
// 全肯定カード（1日1回引けるトレカ）
// ---------------------------------------------------------------------------
/** N < R < SR < UR < AAR(All-Affirmation Rare)。 */
export type CardRarity = 'N' | 'R' | 'SR' | 'UR' | 'AAR';
export type CardAttribute = 'light' | 'dark' | 'fire' | 'water' | 'wind' | 'earth';
/**
 * カード1枚。未所持でも定義部分は返るので、コレクションは常に全30枠を描ける。
 * ja/en 双方が入っているのは、ロケール切替を再フェッチ無しで効かせるため。
 */
export type CardView = {
	/**
	 * 段内の通し番号。カードの同一性は (volume, id) の組で決まる。表示は v1-001 形式。
	 * 記念日カード（volume = 0）では 西暦*100 + slot が入るので、カード面には year を出す。
	 */
	id: number;
	/** カード段（初段=1）。 */
	volume: number;
	rarity: CardRarity;
	attribute: CardAttribute;
	atk: number;
	def: number;
	nameJa: string;
	nameEn: string;
	raceJa: string;
	raceEn: string;
	textJa: string;
	textEn: string;
	owned: boolean;
	/** 以下は owned のときだけ入る。 */
	instanceId?: string;
	/** 引いた瞬間に botたんが付けたコメント。生成中は未定義。 */
	commentJa?: string;
	commentEn?: string;
	/** 同じカードを引いた回数（初回=1）。 */
	duplicateCount?: number;
	/**
	 * 累計枚数（CARD-15）。導入後に自分で引いた枚数と、ボードで初めて受け取った1枚。
	 * 本人の図鑑・引いた結果・受け取った結果にだけ入る。
	 */
	drawnTotal?: number;
	acquiredAt?: string;
	firstOwnerDid?: string;
	/** おすそわけボードから受け取ったカードのとき、「〜からもらった」の相手。 */
	receivedFrom?: CardReceivedFrom;
	/** カード面に敷く背景画像のベース名。`/card-art/{art}.webp` を引く。無ければ文字だけのカード。 */
	art?: string;
	/** 記念日カードなら true。図鑑とは別枠に置き、コンプ率にも数えない。 */
	anniversary?: boolean;
	/** 記念日カードのみ。何年ぶんの1枚か。図鑑番号の代わりにこれを出す。 */
	year?: number;
};
/**
 * 「〜からもらった」の相手。kind=bot は botたんの分（ボードに無い AAR）、anonymous は提供者が退会済み。
 * kind=user のときだけ did と名前が入る。
 */
export type CardReceivedFrom =
	| { kind: 'user'; did: string; handle: string; displayName?: string }
	| { kind: 'bot' }
	| { kind: 'anonymous' };

/** おすそわけボードのカード1種。在庫の枚数と提供者は見せない（ある／ないだけ）。 */
export type CardBoardEntry = {
	card: CardView;
	/** ボードに1枚以上ある。AAR は botたんの分があるので常に true。 */
	available: boolean;
	/** 受け取るのに払う Ƶ。ボードに無い AAR は botたんの額（300）。 */
	price: number;
	/** 置いたときにもらえる Ƶ（1枚あたり）。 */
	zenny: number;
	/** 今置ける枚数（手元に3枚を残し、ゼンカツでお休み中の在庫は除く）。 */
	donatable: number;
	/** 未所持で在庫があり、残高が足りる。 */
	canTake: boolean;
	/** 自分が「ほしい」を付けている（CARD-13）。 */
	wanted?: boolean;
	/** 持っているカードで、自分以外にほしい人がいる。人数と名前は返らない。 */
	wantedByOthers?: boolean;
};
export type CardBoardView = {
	balance: number;
	/** 今回はじめての Ƶ を配ったときだけ、その額。 */
	welcomeGranted?: number;
	cards: CardBoardEntry[];
};
export type DonatedCard = {
	volume: number;
	id: number;
	rarity: CardRarity;
	quantity: number;
	/** このカードで受け取った Ƶ（1枚あたり × 枚数）。 */
	zenny: number;
};
export type DonateCardsResult = { donated: DonatedCard[]; earned: number; balance: number };
export type TakeBoardCardResult = { card: CardView; paid: number; balance: number };
export type PutCardWantResult = { wanted: boolean };
/** 引いて所持が4枚以上になり、引いた1枚をボードに置いたとき（CARD-14）。 */
export type AutoDonatedCard = { zenny: number; balance: number };

/** my_nagi は1日1回の抽選枠、anniversary は記念日に配られる特別枠。reaction は廃止した枠で、過去のデータにだけ現れる。 */
export type CardDrawSource = 'my_nagi' | 'reaction' | 'anniversary';
/** その日が記念日で、まだ受け取っていない1枚。 */
export type PendingAnniversary = {
	slot: number;
	nameJa: string;
	nameEn: string;
	/** モーダルを開く前に先読みするための背景画像名。 */
	art?: string;
};
export type CardDrawSlotStatus = {
	canDraw: boolean;
	cardVolume?: number;
	cardId?: number;
};
/** 本日の取得枠。自分のコレクションを見ているときだけ返る。 */
export type CardDrawStatus = {
	/** 旧AppView互換。通常枠の状態。 */
	canDraw: boolean;
	/** 次に引ける時刻（ISO8601）。JST 4:00 が境界。 */
	nextDrawAt: string;
	todayCardVolume?: number;
	todayCardId?: number;
	/** 段階配備中の旧AppView応答では未定義。 */
	myNagi?: CardDrawSlotStatus;
};
export type CardCollectionView = {
	cards: CardView[];
	/** 図鑑の枚数。**記念日カードは含まない**（コンプ率を動かさないため）。 */
	ownedCount: number;
	totalCount: number;
	drawStatus?: CardDrawStatus;
	/** 所持している記念日カード。図鑑とは別枠で、取得の古い順。 */
	anniversaryCards?: CardView[];
	/** 本日ぶんの未受領の記念日。自分のコレクションを見ているときだけ返る。 */
	pendingAnniversary?: PendingAnniversary[];
	/**
	 * まだ PDS に控えを書いていないドロー。自分のコレクションを見ているときだけ返る。
	 *
	 * ドローは AppView 側で先に確定するので、そのあとの createRecord が失敗すると控えだけが
	 * 欠ける（オフライン、PDS 落ち、アプリを閉じた）。正しさではなく遅延の問題なので、
	 * 次に開いたときにここを順に書けばよい。過去ぶんもここから埋まる。
	 */
	unmirroredDraws?: UnmirroredDraw[];
};
/** 控えがまだ無いドロー1件。 */
export type UnmirroredDraw = {
	drawDate: string;
	source: CardDrawSource;
	volume: number;
	id: number;
};
export type DrawCardResult = {
	card: CardView;
	source: CardDrawSource;
	/** true ならその枠は引き済みで、返っているのはその枠のカード。 */
	alreadyDrawn: boolean;
	isNew: boolean;
	/** true の間は botたんコメントを生成中。getCards で取り直す。 */
	commentPending: boolean;
	drawStatus: CardDrawStatus;
	/**
	 * この1枚を引いた日（JST 4:00 始まりの "YYYY-MM-DD"）。PDS へ控えを書くときの rkey に使う。
	 * 日付境界の計算をクライアントに二重定義しないよう、サーバが返したものをそのまま使う。
	 */
	drawDate: string;
	/**
	 * source=anniversary のみ。同じ日に複数の記念日が重なることがあるので、今回受け取った
	 * ぶんを全部返す。card はこの先頭と同じ。
	 */
	cards?: CardView[];
	/** 引いた1枚をおすそわけボードに置いたときだけ入る（CARD-14）。同じ日の再応答では入らない。 */
	autoDonated?: AutoDonatedCard;
};
export type GuestCardDrawResult = DrawCardResult & {
	/** 通常カードと同じ JST 4:00 境界。これを越えたローカル結果は破棄する。 */
	expiresAt: string;
};

// ゼンカツ！（1日1回、お題に手持ちのカード1〜3枚で答える遊び）
export type ZenkatsuTone = 'neta' | 'sunao';
/** その日のお題。初回アクセス時に確定し、以後は動かない。 */
export type ZenkatsuThemeView = {
	volume: number;
	id: number;
	themeDate: string;
	textJa: string;
	textEn: string;
	/** 追い風の属性。その日「噛み合う」札を決める主軸。 */
	attribute: CardAttribute;
	/** 追い風の種族（任意）。持っていない人が出るので副次的な扱い。 */
	raceJa?: string;
	tone: ZenkatsuTone;
};
/**
 * 記録に出す1件。**スコアも順位も含まない**（全肯定なので勝敗を作らない）。
 * 出した札と botたんの総評だけ。
 */
export type ZenkatsuSubmissionView = {
	uri: string;
	cid: string;
	author: ActorView;
	cards: CardView[];
	commentJa?: string;
	commentEn?: string;
	/** true の間は総評を生成中。取り直すと入る。 */
	commentPending: boolean;
	/**
	 * 作者の意図。モデレーション判定が済んだものだけが来る。
	 * 他人の解釈を先に見せないよう、最初は畳んで出す。
	 */
	note?: string;
	/** note の言語（レコードの langs）。投稿の langs と同じく翻訳の要否に使う。 */
	noteLangs?: string[];
	/** その日の追い風に乗っていた枚数。**得点ではない**（得点は隠しで表示しない）。 */
	tailwindCount: number;
	/** 成立したコンボ。成立したものだけがサーバから来る（未発見のぶんは送られない）。 */
	combos: ZenkatsuSubmissionCombo[];
	/**
	 * 提出レコードに付いたリアクション。
	 * subject は本人の repo にある `com.suibari.nagi.zenkatsu` そのものなので、
	 * 投稿・ニュースとまったく同じ経路で付く。AppView 未更新でも落ちないよう任意。
	 */
	reactions?: ReactionView[];
	createdAt: string;
	indexedAt: string;
};
/** 記録に出す、成立したコンボの要約。 */
export type ZenkatsuSubmissionCombo = {
	volume: number;
	id: number;
	nameJa: string;
	nameEn: string;
	descJa: string;
	descEn: string;
};
/** 今日出せる札1種。 */
export type ZenkatsuPlayableCard = {
	volume: number;
	id: number;
	/** 在庫のうち、今日出せる枚数。0 なら全部クールダウン中。 */
	available: number;
	/** available が 0 のとき、いちばん早く戻る1枚があと何日でおきるか。 */
	restingDays?: number;
	/** おためしカード（CARD-11）。持っていないが、おためし手札の期間だけ出せる。 */
	trial?: true;
};
export type ZenkatsuViewerState = {
	submitted: boolean;
	submissionUri?: string;
	playable: ZenkatsuPlayableCard[];
	/** 1回に出せる最大枚数。**下限は無い**（1枚でもよい）。 */
	maxCards: number;
};
export type ZenkatsuFeed = {
	theme: ZenkatsuThemeView;
	submissions: ZenkatsuSubmissionView[];
	cursor?: string;
	viewer?: ZenkatsuViewerState;
};
/** ニュース1件。レアドローとゼンカツのハイライトが同じ列に並ぶ。 */
export type CardNewsItem = {
	uri: string;
	cid: string;
	/**
	 * `comboFound` は「そのコンボを世界で最初に成立させた回」。
	 * ゼンカツの回であることは `zenkatsu` と同じなので中身の作りは変わらず、
	 * **見出しだけが変わる**。サーバは同じ提出を `zenkatsu` としては返さない
	 * （同じ uri の項目が2つ並ぶと一覧のキーが重複する）。
	 */
	type: 'cardGet' | 'zenkatsu' | 'comboFound';
	author: ActorView;
	at: string;
	card?: CardView;
	cards?: CardView[];
	themeJa?: string;
	themeEn?: string;
	commentJa?: string;
	commentEn?: string;
	/** type=zenkatsu のとき。作者の意図（判定済みのものだけ）。 */
	note?: string;
	/** type=zenkatsu のとき。note の言語。 */
	noteLangs?: string[];
	/**
	 * type=zenkatsu のとき。成立したコンボ。
	 * ニュースに出すのは、**攻略がコミュニティに伝わる道**にするため。
	 * 未成立のぶんはサーバから送られないので、これで定義が漏れることはない。
	 */
	combos?: ZenkatsuSubmissionCombo[];
	/**
	 * type=comboFound のとき。`combos` のうち、**この回が世界初だったぶんだけ**。
	 * 索引した時点のスナップショットなので、発見者が後からレコードを消しても
	 * マイデッキ側の pioneer 判定（最古の未削除提出）とずれることがある。
	 */
	pioneerCombos?: ZenkatsuSubmissionCombo[];
	/** type=zenkatsu のとき。追い風に乗っていた枚数。**得点ではない。** */
	tailwindCount?: number;
	/** ニュース項目に付いたリアクション。subject は uri/cid の実レコード。 */
	reactions?: ReactionView[];
};
export type CardNewsFeed = {
	items: CardNewsItem[];
	cursor?: string;
};

/** マイデッキに出す、成立させたことのあるコンボ1件。 */
export type ZenkatsuComboView = {
	volume: number;
	id: number;
	nameJa: string;
	nameEn: string;
	descJa: string;
	descEn: string;
	/** スロットごとの構成札。1スロットに複数あるのは「どちらでもよい」という意味。 */
	slots: CardView[][];
	firstPlayedDate: string;
	/** 世界で最初に見つけた人。 */
	pioneer?: ActorView;
	isPioneer: boolean;
};
export type ZenkatsuTrophyView = {
	kind: string;
	themeDate: string;
	themeJa?: string;
	themeEn?: string;
	submissionUri: string;
	commentJa?: string;
	commentEn?: string;
};
/**
 * まだ出していないコンボの伏せ札。名前も構成札も伏せ、手がかりだけ届く。
 * 謎かけは世界で誰かが見つけたあとにだけ入る。
 */
export type ZenkatsuComboHint = {
	volume: number;
	id: number;
	/** 必要な枚数（スロット数）。 */
	size: number;
	/** 世界で誰かがもう見つけているか。 */
	discovered: boolean;
	hintJa?: string;
	hintEn?: string;
};
export type ZenkatsuDeckView = {
	/** 存在するコンボの総数。未発見のぶんは中身を伏せる。 */
	comboTotal: number;
	combos: ZenkatsuComboView[];
	/** 未発見ぶんの伏せ札。図鑑番号順。伏せ札を返さない古い AppView では無い。 */
	hints?: ZenkatsuComboHint[];
	trophies: ZenkatsuTrophyView[];
};

/** botたんに頼んだ絵文字の生成。候補は透過 PNG の data URL で、1日で消える。 */
export type EmojiGenerationView = {
	id: string;
	prompt: string;
	/** 絵文字に書く文字（botたんの解釈）。 */
	lettering?: string;
	/** 登録名と説明の案（botたんが付ける）。そのまま登録に使う。絵文字名は重複してよい。 */
	name: string;
	description: string;
	aspect: 'square' | 'wide' | 'long';
	state: 'queued' | 'running' | 'done' | 'failed';
	/** queued のときだけ。自分より前にある依頼の数。 */
	queuePosition?: number;
	candidates: { image: string; width: number; height: number }[];
	total: number;
	error?: string;
	createdAt: string;
	finishedAt?: string;
	expiresAt: string;
};

/**
 * アドベントカレンダーのカード1枚（nagi-lexicon の AdventCardView と対）。
 * 選んだ時点の見出しと一言を持ち、元のポストが後から消えても変わらない。
 */
export type AdventCardView = {
	year: number;
	/** 1〜24（25日はカードを選ばない）。プレゼントカードを同じ形で表すときだけ 25。 */
	day: number;
	actor: ActorView;
	/** 元のポスト。消えていれば付かない。 */
	postUri?: string;
	titleJa: string;
	titleEn: string;
	commentJa: string;
	commentEn: string;
	publishedAt: string;
};
export type AdventCalendarView = {
	year: number;
	/** 公開済みの最新の日（0 = まだ開いていない）。 */
	openedDay: number;
	/** 次の日が開く時刻。12/25 が開いたあとは付かない。 */
	nextOpenAt?: string;
	cards: AdventCardView[];
	/** 閲覧者がミュートした相手のカードを伏せた日（SEASON-03）。閲覧者付きの応答にだけ付く。 */
	mutedDays?: number[];
	/** 書いた人のアカウントが使えないカードを伏せた日（SEASON-15）。閲覧者によらない。 */
	unavailableDays?: number[];
	/** みんなの飾り（SEASON-18・19）。12/25 0:00 以降だけ付く。位置の順。 */
	ornaments?: AdventOrnamentView[];
	/** 閲覧者がプレゼントカードの対象者のときだけ付く（SEASON-20）。 */
	present?: { token: string; message?: AdventPresentMessage };
};
/**
 * みんなの飾り1つ（nagi-lexicon の getAdventCalendar#ornament と対）。座標はツリーの箱に対する
 * 1000 分率。actor はゲストの応答にも付き、閲覧者付きの応答ではミュートした相手にだけ付かない。
 * 古い AppView はゲストの応答には付けない。
 */
export type AdventOrnamentView = {
	x: number;
	y: number;
	actor?: ActorView;
	/**
	 * その人のプレゼントカード（SEASON-27）。actor と同じ条件で付く。
	 * 公開URLの値は含まない。付けない古い AppView では、押すと名前の吹き出しになる。
	 */
	present?: { message?: AdventPresentMessage };
};
/**
 * botたんが受け取った人の公開投稿から書いた、プレゼントカードの個別の文面（SEASON-23）。
 * 無いときはクライアントの定型文（ADVENT_PRESENT_TEXT）を使う。
 */
export type AdventPresentMessage = {
	titleJa: string;
	titleEn: string;
	commentJa: string;
	commentEn: string;
};
/** プレゼントカードの受け取った人と、あれば個別の文面（getAdventPresent）。 */
export type AdventPresentView = {
	year: number;
	actor: ActorView;
	message?: AdventPresentMessage;
};
export type AdventReadState = {
	year: number;
	lastSeenDay: number;
	/** 開封演出を見終えた自分のカードの日。 */
	openedDays: number[];
};

/** 季節イベントの既読（SEASON-06 / SEASON-08）。 */
export type SeasonalEvent = 'wrapped' | 'hatsunagi';
export type SeasonalSeen = { event: SeasonalEvent; year: number };

/** ふりかえりの1週。気分は -5〜+5（本人の修正を優先）の中央値と中央50%帯。 */
export type WrappedWeekView = { start: string; median?: number; q1?: number; q3?: number };
/** weight はワードクラウドの大きさの段階（1〜5）。回数は本人にだけ付く（SEASON-05）。 */
export type WrappedEmojiView = { emoji: string; emojiUri?: string; weight: number; count?: number };
/** よく関わった人。本人にだけ返る（SEASON-13）。weight はアバターの大きさの段階（1〜5）。 */
export type WrappedPersonView = { actor: ActorView; weight: number; count: number };
/**
 * 全肯定流行語大賞の1語と botたんの一言。回数は誰にも返らない（SEASON-25）。
 * postUri は代表ポストの AT-URI。旧結果には無い。
 */
export type WrappedBuzzwordView = { term: string; comment: string; postUri?: string };
export type WrappedView = {
	year: number;
	actor: ActorView;
	/** preparing: botたんがまとめている / empty: その年の公開投稿が無い。 */
	status: 'preparing' | 'ready' | 'empty';
	shared: boolean;
	from?: string;
	to?: string;
	/** 週ごとの気分。本人にだけ返る（SEASON-05）。 */
	weeks?: WrappedWeekView[];
	/** 0〜23時の投稿数。本人にだけ返る（SEASON-13）。 */
	hours?: number[];
	/** 月〜日の投稿数。本人にだけ返る（SEASON-13）。 */
	weekdays?: number[];
	/** 全肯定流行語大賞。先頭が大賞、続く最大2語がノミネート（SEASON-25）。 */
	buzzwords?: WrappedBuzzwordView[];
	/** 流行語大賞の一言に添える botたん（名前・アバター）。buzzwords があるときだけ付く。 */
	botActor?: ActorView;
	emojis?: WrappedEmojiView[];
	/** よく関わった人。本人にだけ返る（SEASON-13）。 */
	people?: WrappedPersonView[];
	review?: string;
	reviewLang?: 'ja' | 'en';
	/** 運営者の公開前プレビュー（SEASON-28）。true のときは shared が常に false。 */
	preview?: boolean;
	/**
	 * プレビューで仮に書く総評・流行語大賞の状態（SEASON-28）。結果の行がまだ無いプレビューにだけ付く。
	 * 書けたものは review / buzzwords に入る（作り直し中は前の結果）。
	 */
	previewGeneration?: WrappedPreviewGenerationView;
};

/** generating: 書いている（作り直し中を含む） / ready: 書けた / failed: 書けなかった（集計だけ）。 */
export type WrappedPreviewGenerationView = {
	state: 'generating' | 'ready' | 'failed';
	/** 書き終えた時刻（ISO 8601）。作り直し中は前の結果の時刻。 */
	generatedAt?: string;
};

/** 項目と、その欄に書く botたんの一言（SEASON-10）。 */
export type OmikujiItemView = {
	key: string;
	labelJa: string;
	labelEn: string;
	commentJa?: string;
	commentEn?: string;
};
export type OmikujiPaperView = {
	year: number;
	title: string;
	items: OmikujiItemView[];
	commentJa?: string;
	commentEn?: string;
	commentStatus: 'writing' | 'ready' | 'failed';
};
export type GuestOmikujiView = { paper: OmikujiPaperView };
export type OmikujiView = OmikujiPaperView & { actor: ActorView; slot: number; tiedAt: string };
export type OmikujiMutedView = { muted: true };
/** 結んだ人のアカウントが使えないおみくじ（SEASON-17）。 */
export type OmikujiUnavailableView = { unavailable: true };
/**
 * 結び目。閲覧者がミュートした相手なら muted（SEASON-11）、結んだ人のアカウントが使えなければ
 * unavailable（SEASON-17）を立て、どちらも actor を付けない。
 */
export type OmikujiKnotView = {
	slot: number;
	actor?: ActorView;
	muted?: boolean;
	unavailable?: boolean;
	/** プレビュー（SEASON-28）の見本の結び目。actor を持たず、紙を同梱する。 */
	dummy?: boolean;
	paper?: OmikujiPaperView;
};
export type OmikujiMineView = {
	paper: OmikujiPaperView;
	slot?: number;
	/** 本人の repo に控えが保存されて紐に並んでいるか。 */
	recordSaved: boolean;
	/** 結んだあとに本人が控えを消した。 */
	removed?: boolean;
};
export type OmikujiBoardView = {
	year: number;
	rows: number;
	knotsPerRow: number;
	drawOpen: boolean;
	knots: OmikujiKnotView[];
	reservedSlots: number[];
	mine?: OmikujiMineView;
	/** 運営者の公開前プレビュー（SEASON-28）。true のときは drawOpen が false で mine を持たない。 */
	preview?: boolean;
	/** プレビューで「引く」と出る紙の見本。 */
	previewPaper?: OmikujiPaperView;
};

/** botたんの通常の返事の長さ（PROFILE-02）。 */
export type NagiReplyLength = 'short' | 'normal' | 'long';
