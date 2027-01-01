# 検索・OGP・静的配信・デプロイ

## Purpose

### 機能概要

公開してよいページを検索やSNSから見つけられるようにし、共有時には内容に合うプレビューを返す配信機能である。中身のある公開記事と、ログイン後にデータを読む空のアプリ画面を区別し、こっそり投稿や保護対象の本文を検索・共有画像へ出さない。

SvelteKitの静的HTMLとSPA fallbackに、Vercel Functions（移行後はCloudflare Workers）を組み合わせる。共有画像の描画は配信の前段から切り離した別ホストのOG描画サービスで行う。OAuth用metadataやCSPも配信構成と整合させるが、記事の索引可否と利用者の認可は別の判断である。

### 機能一覧

| 機能                     | 役割・利用者ができること                                                 | 詳細要件                              |
| ------------------------ | ------------------------------------------------------------------------ | ------------------------------------- |
| 索引可能なページの宣言   | 本文を返せたページだけが検索向けメタ情報を持つ。                         | [SEO-01](#seo-01)                     |
| canonicalとsitemap       | 実体のあるURLを統一し、記事集合を共有する。                              | [SEO-02](#seo-02)                     |
| 共有画像                 | 投稿の添付やプロフィール・季節カードに応じたOGPを返す。                  | [SEO-03](#seo-03)                     |
| 外部取得の制限           | 画像やshell取得を信頼できる宛先へ限定する。                              | [SEO-04](#seo-04)                     |
| 静的配信とfallback       | 生成済み本文を優先し、アプリ画面と未知URLを分ける。                      | [SEO-05](#seo-05)                     |
| CSPとローカル開発        | 本番の制約と開発proxy、必要なmedia/worker経路を揃える。                  | [SEO-06](#seo-06)                     |
| 記事の検証情報           | 公開URLとstandard.siteレコードの対応をHTMLへ示す。                       | [SEO-07](#seo-07)                     |
| アクセス解析             | 流入、ページ遷移、ログイン画面で選んだ経路ごとの認証段階を集計する。     | [SEO-08](#seo-08)                     |
| ブラウザ用 favicon       | タブで Nagi を識別できる角丸のアイコンを表示する。                       | [SEO-09](#seo-09)                     |
| 設置ページ別の登録計測   | 参加CTAの表示から登録までを設置ページ種別ごとに集計する。                | [SEO-10](#seo-10)                     |
| OAuth終了の計測          | 手動ログアウトとセッション喪失の件数を理由別に集計する。                 | [SEO-11](#seo-11)                     |
| シェア操作の計測         | シェアの操作が押された回数を宛先とシェアの種類ごとに集計する。           | [SEO-12](#seo-12)                     |
| 投稿インテントの解析     | `/compose` で受け取った文面をアクセス解析へ送らない。                    | [SEO-13](#seo-13)                     |
| 認可からの経過日数       | OAuth診断に、ログインの認可からの経過日数を付ける。                      | [SEO-14](#seo-14)                     |
| Push購読の計測           | 端末のPush購読の購読・解除・消失・無効化・自動の修復を記録する。         | [SEO-15](#seo-15)                     |
| Previewの公開範囲        | developのPreviewを索引から外し、Pushを止め、共有URLの扱いを決める。      | [SEO-16](#seo-16) / [SEO-17](#seo-17) |
| 静的ファイルのキャッシュ | ハッシュの無い画像や起動用スクリプトを、種類ごとの期間キャッシュさせる。 | [SEO-18](#seo-18)                     |
| 共有画像の描画サービス   | 共有画像を別ホストで描き、止まっていれば既定の画像へ劣化させる。         | [SEO-19](#seo-19)                     |
| Cloudflare Workers配信   | Vercelと同じ規則・応答で、Workers Freeから配信する。                     | [SEO-20](#seo-20)                     |
| 告知するページのカード   | 外部で告知するURLの初期HTMLに、タイトル・説明・画像を入れる。            | [SEO-22](#seo-22)                     |

### 主な利用の流れ

1. ビルドで公開可能な記事集合を取得し、本文HTMLとsitemapを生成する。
2. 公開URLへのアクセスには生成済みHTMLを優先し、必要なアプリ画面だけshellへ流す。
3. 検索向けメタ情報またはnoindexを返し、共有先には対象に合うOGPを示す。通常投稿は公開できる添付からカードの画像を選ぶ。
4. hydration後はアプリとして動作する。外部の補助取得に失敗しても定義した範囲で表示を継続する。
5. ログイン画面でハンドル入力かアカウント作成を選ぶと、受付からOAuth成功までを経路別に計測する。Nagiプロフィールを初めて保存したときは登録完了を計測する。
6. 認証セッションの終了は、手動ログアウトとセッション喪失を理由別に計測し、認可からの経過日数を付ける。
7. 端末のPush購読が付いた・外れた・消えていた・サーバー側で止められていたことを計測する。

この文書は現行クライアントの振る舞いを整理する。設計判断は [design.md](design.md)、導入時の証跡は [コメント原文](../../reference/comment-snapshot/seo-deployment.md)、既知の不整合は [known-gaps.md](../../known-gaps.md) に分けて記録する。シナリオは確認条件であり、全外部環境での実行合格を示すものではない。

## Requirements

<a id="seo-01"></a>

### Requirement: SEO-01 索引への明示同意

ルートloadのPageSeoを索引可能の合図とし、無ければlayoutはnoindexを出さなければならない（MUST）。canonicalとsitemapのoriginは共通値にし、空のSPA shellはX-Robots-Tagで索引から除く。生成済みblog HTMLまで一律noindexにしない。

#### Scenario: データの無いページ

- **WHEN** loadがPageSeoを返さない
- **THEN** パスの許可表だけでindexしない

#### Scenario: 生成済み記事とshell

- **WHEN** 同じ/blog配下へアクセスする
- **THEN** 実体HTMLとフォールバックshellの索引可否を分ける

<a id="seo-02"></a>

### Requirement: SEO-02 sitemapとlastmod

sitemapはprerenderルートで生成し、実体のある静的パスと共通の動的索引集合を使わなければならない（MUST）。規約・ポリシー以外は根拠の無いlastmodを捏造しない。URLはXMLとして必要なエスケープをする。

#### Scenario: 記事集合の生成

- **WHEN** entriesとsitemapを作る
- **THEN** 同じ取得結果を使い存在しないURLを増やさない

<a id="seo-03"></a>

### Requirement: SEO-03 OGPの非公開境界

こっそり投稿は作者情報も外へ出さずサイト共通画像へ戻さなければならない（MUST）。既定でぼかすラベル等の投稿は本文でなく定型文を出す。shortcodeと画像行を文字として載せず、改行は保ちながら行数・文字数で欠けを避ける。

通常投稿のスレッドURLでは、投稿自身の添付順で最初に公開・取得できる画像を共有画像にし、該当画像がなければ公開・取得できる添付動画のサムネイルを使わなければならない（MUST）。どちらも使えなければ従来の投稿カードを返す。投稿が公開プレビューの保護対象なら、添付を候補にしない。個別にCWが付いた添付も候補から外す。取得時には投稿の現在の公開条件を適用する。

#### Scenario: こっそり共有URL

- **WHEN** 投稿カード画像を要求する
- **THEN** 本文・名前・アバターを出さない

#### Scenario: 未開封の未来アドベント

- **WHEN** 公開前の日をURLで指定する
- **THEN** その日のカード内容を先に表示しない

#### Scenario: 画像と動画を添付した公開投稿

- **WHEN** 複数の公開画像と動画のある通常投稿のURLを共有する
- **THEN** 添付順で最初に取得できる画像を `og:image` と `twitter:image` の共有画像に使う

#### Scenario: 公開動画を添付した投稿

- **WHEN** 公開して取得できる画像がなく、公開動画のサムネイルを取得できる
- **THEN** そのサムネイルを `og:image` と `twitter:image` の共有画像に使う

#### Scenario: 個別にCWを付けた添付

- **WHEN** 公開投稿の先頭画像にCWがあり、後続に公開・取得できる画像がある
- **THEN** CW付き画像を候補から外し、後続の画像を使う

#### Scenario: 添付を取得できない投稿

- **WHEN** 添付がないか、すべての候補が取得失敗または非対応の形式である
- **THEN** 従来の投稿カードを返す

#### Scenario: 投稿全体に公開制限がある

- **WHEN** こっそりのスレッド、投稿全体のCW、既定でぼかすラベル、削除または利用不可の投稿のカード画像を要求する
- **THEN** 添付画像と動画サムネイルを返さず、既存の公開保護に従う

#### Scenario: 添付公開後に投稿が保護対象になる

- **WHEN** 公開時の共有画像URLをNagiへ再要求し、その時点の投稿が保護対象である
- **THEN** 過去の公開状態で取得した添付画像や動画サムネイルを返さない

<a id="seo-04"></a>

### Requirement: SEO-04 SSRFと画像形式

SPA shellのfetch先は信頼済みVERCEL_URLとし、外部Host入力を取得先へ使ってはならない（MUST）。OGPプロフィール画像は自前blob proxy相対URLを正規経路とし、任意DB URLをレンダラーへ取得させない。WebP等は許可されたDID/CIDからBluesky CDN JPEGを作り、変換ライブラリを追加しない。

#### Scenario: 細工したHost

- **WHEN** 外部入力のHostヘッダーで関数を呼ぶ
- **THEN** そのホストをfetch先に採用しない

#### Scenario: WebPアバター

- **WHEN** OGPのSVG→PNGで直接描画できない形式を受ける
- **THEN** DID/CID対応のJPEG経路へ代替する

<a id="seo-05"></a>

### Requirement: SEO-05 静的配信と限定フォールバック

index.htmlは検索向けトップ、アプリ専用ルートは200.html、未知URLは404にしなければならない（MUST）。未生成blogは/api/spaへ戻し、blogの消失や取得失敗による限定的404だけを許容する。ニュース未到達とat://検証リンクは限定例外とし、他のエラーまで握らない。

#### Scenario: 未知URL

- **WHEN** 定義も実体も無いページへアクセスする
- **THEN** 汎用SPA成功にせず404にする

#### Scenario: shell取得失敗

- **WHEN** Vercel静的shellの補助取得が落ちる
- **THEN** 既存の/200フォールバックへ戻す

<a id="seo-06"></a>

### Requirement: SEO-06 CSPと開発proxy

CSPはhashモードでbootstrapに追従し、任意PDS/OAuthのHTTPSと動画等の必要blob利用を許可しなければならない（MUST）。HTTP loopbackとローカルAppViewは開発時だけ許可し、開発ブラウザは127.0.0.1で開く。開発判定は任意名のmodeでなくcommandを使う。

#### Scenario: sync後の開発起動

- **WHEN** 本番用CSPの生成物がある
- **THEN** 同一origin Vite proxyでAppView通信と画像を扱う

#### Scenario: HEICやHLS

- **WHEN** blob WorkerやMSEを使う
- **THEN** 必要なworker/media CSPに沿って動作する

<a id="seo-07"></a>

### Requirement: SEO-07 記事検証と共有HTML

動的shellのメタ差し替えではscriptを増やさず生成CSP hashを維持しなければならない（MUST）。standard.site検証linkはプリレンダとSPA補助の両方へ出す。英語表示の人がシェアするリンク（アドカレ・ふりかえり・おみくじ・名刺のプロフィール・ブログ記事・ポストのURLのコピー）には `lang=en` を付け、リンク先のOGPのタイトル・説明・画像の代替テキストと共有画像（プロフィールカード・ポスト・ブログ・ふりかえり・おみくじ・アドカレ）はこれを引き継いで英語にする。`lang` が無いリンクは日本語とする。共有画像の配色は閲覧者テーマに左右させない。

#### Scenario: Blueskyへ記事URLを貼る

- **WHEN** 記事HTMLを取得する
- **THEN** document/publicationを識別できる検証情報を含む

#### Scenario: 英語のカード共有

- **WHEN** lang=en付きのリンクを共有する
- **THEN** OGPも英語にする

#### Scenario: 英語表示の人がふりかえりをシェアする

- **WHEN** UI言語が英語の人がふりかえりのシェアのリンクをコピーする
- **THEN** リンクに lang=en が付き、リンク先のOGPのタイトル・説明と共有画像が英語になる

#### Scenario: 英語のプロフィールカード

- **WHEN** lang=en付きのプロフィールのリンクを共有する
- **THEN** 共有画像の紹介文・登録日・更新日の表記と画像の代替テキストが英語になる

<a id="seo-08"></a>

### Requirement: SEO-08 アクセス解析の送信範囲

本番環境では、Cookieを使わないアクセス解析としてUmami Cloudだけへページの閲覧を送らなければならない（MUST）。UmamiはサイトIDが設定された本番ビルド（AUTH-01の本番の判定）を本番ホストで開いたときだけ読み込む。Umamiへは、URLのクエリ文字列とハッシュを送ってはならない。参照元は送る。解析の訪問者を利用者のDIDやアカウントと結び付けてはならない。ブラウザがDo Not Trackを送っている場合はUmamiへ送らない。CSPは、Umamiのトラッカーの配信元だけを外部のscriptとして許可する。送信先と送信内容を変えるときは、プライバシーポリシーの記述を同時に改める。

Umamiで参加CTAと新規作成ボタンのクリック、登録先の選択、認証受付から登録完了までの各段階を集計する（MUST）。ログイン画面で経路を選んだ後のイベントには `auth_path` を付ける。許可値はハンドル経由の `existing_account` とアカウント作成経由の `create_account` とする。

#### Scenario: ほかの解析サービス

- **WHEN** 本番でページを移動する、またはOAuthやPushの診断を記録する
- **THEN** Vercel Web Analyticsなど、Umami以外の解析サービスへは送らない（2026-12-24 オーナー決定、#528）

#### Scenario: 検索結果ページの閲覧

- **WHEN** 本番で `/search?q=...` を開く
- **THEN** Umamiへは `/search` のパスと参照元だけを送り、検索語は送らない

#### Scenario: Googleからニュースへ来て別のページへ移る

- **WHEN** Google検索の結果からニュース記事を開き、続けて別のページへ移動する
- **THEN** Umamiで、同じ訪問の中の入口ページ・移動先・滞在時間を確認できる

#### Scenario: サイトIDが無い・開発環境・プレビュー

- **WHEN** サイトIDが未設定、開発サーバ、または本番以外のホスト名で開く
- **THEN** Umamiへは何も送らない

#### Scenario: Do Not Trackが有効なブラウザ

- **WHEN** Do Not Trackを送るブラウザで本番を開く
- **THEN** Umamiへは何も送らない

#### Scenario: ログイン中の閲覧

- **WHEN** ログインした利用者がページを移動する
- **THEN** UmamiへDIDやハンドルを訪問者の識別子として送らない

#### Scenario: OAuth診断

- **WHEN** OAuthの復旧結果を診断イベントとして記録する
- **THEN** 項目をUmamiへ送り、Umamiが読み込まれていなければ失敗せずに省く

#### Scenario: ゲスト向け参加CTA

- **WHEN** 未ログインの閲覧者が参加CTAを押す
- **THEN** Umamiに `signup_cta_click` を送る

#### Scenario: アカウント作成ボタンのクリック

- **WHEN** 未ログインが確定した利用者が「アカウント作成」を押して登録先の選択欄を開く
- **THEN** `signup_create_account_click` を `auth_path=create_account` 付きで1回送る。認証操作受付とOAuth開始はこの時点では送らず、「戻る」自体も計上しない

#### Scenario: 登録先の選択

- **WHEN** 未ログインが確定した利用者の登録先の選択を受け付ける
- **THEN** `signup_hosting_provider_select` を `auth_path=create_account` と許可値の `hosting_provider` 付きで1回送る。許可値は `nagi` と `bluesky` とする。認可URL取得の成否にかかわらず選択を計上する

#### Scenario: 認証操作の受付

- **WHEN** 未ログインが確定した利用者のハンドル入力によるログイン操作（ボタンまたはEnter）、または登録先を選んで認可へ進む操作を受け付ける
- **THEN** 認可URLの取得を始める前に `signup_auth_submit` を経路付きで1回送る。空欄や処理中の重複操作など、受け付けない操作は計上しない

#### Scenario: 登録OAuth開始

- **WHEN** 受け付けた認証操作で認可URLを取得できる
- **THEN** OAuthへ移動する直前に `signup_oauth_start` を同じ経路付きで送る。認可URLの取得に失敗した場合、OAuth開始は計上しない

#### Scenario: OAuth成功

- **WHEN** 計測対象の認証操作に対応するOAuthコールバックが成功し、Nagiのセッションを得る
- **THEN** `signup_oauth_success` を同じ経路付きで1回送る。既存のNagiプロフィールの有無や、初回保存の成否にかかわらず計上する

#### Scenario: 登録完了

- **WHEN** 計測対象のOAuthコールバックで得たセッションが、PDS上のNagiプロフィールの初回保存に成功する
- **THEN** `signup_complete` を同じ経路付きで1回送る。旧版の登録用OAuth状態で戻った場合は `create_account` として初回保存の完了だけを計上する

#### Scenario: 完了を計上しないプロフィール処理

- **WHEN** 既存プロフィールを確認する、または初回保存に失敗する（他のタブによる先行保存を含む）
- **THEN** `signup_complete` を送らない

#### Scenario: 対象外の認証と失敗

- **WHEN** ログイン済みの状態での操作、設定画面などからの再認可、セッション復元、コールバックの再訪、またはOAuthの拒否や失敗が起こる
- **THEN** その操作を `signup_oauth_success` や `signup_complete` に計上しない。設定画面などからの再認可を経路別の認証操作受付やOAuth開始にも計上しない

#### Scenario: 計測情報が欠けているか無効なコールバック

- **WHEN** アプリ用OAuth状態に認証経路の計測情報がないか、許可された値に一致しない
- **THEN** 登録イベントを送らず、OAuthとプロフィール処理は通常どおり行う。有効な旧版の登録用OAuth状態には登録完了の互換条件を適用する

#### Scenario: トラッカーが使えない認証操作

- **WHEN** トラッカーが読み込まれていない、またはイベント送信に失敗する
- **THEN** OAuthとプロフィール処理を継続する

#### Scenario: 登録イベントの送信項目

- **WHEN** Umamiに登録イベントを送る
- **THEN** イベント名、固定ページ種別、外部参照元のHTTP(S)オリジン、既存の端末等の統計項目を送る。DID、ハンドル、トークン、ページタイトル、URLのクエリとハッシュ、動的パスの値は送らない

#### Scenario: Cloudflare Workersで配信する本番

- **WHEN** Workers Buildsで作った本番ビルドを本番ホストで開く
- **THEN** Vercelで配信するときと同じくUmamiへページの閲覧を送る

<a id="seo-09"></a>

### Requirement: SEO-09 Nagi Space と揃えた favicon の角丸

Nagi のブラウザ用 favicon は Nagi の絵柄を保ち、四隅が透明な角丸の正方形でなければならない（MUST）。角丸半径は Nagi Space の基準と同じ、画像の一辺の 21.875% とする。

#### Scenario: ブラウザで Nagi を開く

- **WHEN** ブラウザが Nagi のページを開き、HTML が指定する favicon を取得する
- **THEN** ブラウザが Nagi の絵柄を表示でき、四隅の透明部分による角丸が Nagi Space と同じ比率になる

<a id="seo-10"></a>

### Requirement: SEO-10 CTA設置ページ別の登録イベント

SEO-08の登録計測に加え、Umamiで参加CTAの画面内表示を計測し、CTAが置かれていた画面の種別で、表示・クリック・新規作成ボタンのクリック・登録先の選択・認証操作受付・OAuth開始・OAuth成功・登録完了を集計できなければならない（MUST）。

参加CTAの設置ページ種別は `cta_page_type` で記録しなければならない（MUST）。許可値は `home`（トップのランディング）、`about`（紹介）、`feed`（フィードと旧フィードURL）、`thread_detail`（投稿詳細）、`blog_list`（ブログ一覧）、`blog_detail`（ブログ個別）、`news_list`（ニュース一覧）、`news_detail`（ニュース個別）、`other`（その他の画面にある共通CTA）、`unattributed`（クリック元を引き継いでいない認証）とする。

#### Scenario: 参加CTAの表示

- **WHEN** 未ログイン確定後、前面のタブで計測対象のCTAリンクがビューポートに入る
- **THEN** そのページ表示で最初の1回だけ、`signup_cta_impression` を設置ページ種別付きで送る。同じ表示中の再スクロール、複数CTA、ハッシュだけの移動では追加しない

#### Scenario: 共通CTAの計測範囲

- **WHEN** ランディングの主CTAと末尾、紹介ページの主CTAと末尾、フィードの歓迎カードとゲスト投稿後の登録案内、スレッド・ブログ・ニュース個別の共通紹介、共通サイドバーのログイン・参加CTA、またはスマホ幅のヘッダーのログイン・参加入口が表示される
- **THEN** CTAの表示とクリックを設置ページに計上する。ログイン専用リンクと操作に伴う認証リダイレクトは参加CTAとして扱わない

#### Scenario: スマホ幅のヘッダーの入口

- **WHEN** 未ログイン確定後、スマホ幅で常に見えるヘッダーの「ログイン / Nagiをはじめる」が表示される、または押される
- **THEN** 表示中のページの設置ページ種別で、ほかのCTAと同じ1ページ表示1回の表示とクリックを計上する。ヘッダーと本文のCTAを区別する項目は送らない

#### Scenario: クリックから登録完了までの設置ページ種別

- **WHEN** 未ログインの閲覧者が同じタブで参加CTAからログイン画面へ進み、いずれかの認証経路を選択する
- **THEN** `signup_cta_click` と、選んだ経路で発生した新規作成ボタンのクリック・登録先の選択・認証操作受付・OAuth開始・OAuth成功・登録完了に同じ設置ページ種別を付ける。登録先の選択欄を開く操作と「戻る」では、設置ページ種別を消費しない。経路を選ぶ前のCTA表示とクリックには `auth_path` を付けない。旧版の登録用OAuth状態は従来の設置ページ種別を保持する

#### Scenario: クリック元が引き継がれない登録

- **WHEN** 直接ログインを開く、別タブで開く、ログインを再読み込みする、履歴でログインに戻る、またはいずれかの認証操作を受け付けた後に再試行する
- **THEN** 後続の新規作成ボタンのクリック・登録先の選択・認証イベントの `cta_page_type` を `unattributed` とする

#### Scenario: 登録イベントの送信項目

- **WHEN** Umamiに登録イベントを送る
- **THEN** イベント名、発生画面の固定ルートID、許可値の `cta_page_type`、経路選択後のイベントには許可値の `auth_path`、登録先の選択に限り許可値の `hosting_provider`、イベント発生画面の外部参照元のHTTP(S)オリジン、既存の端末等の統計項目を送る。DID、ハンドル、トークン、ページタイトル、URLのクエリとハッシュ、動的パスの値は送らない

#### Scenario: 経路別の集計

- **WHEN** 本番で新しい計測を受信し、同じ期間の認証イベントを集計する
- **THEN** `auth_path` ごとに受付・OAuth開始・OAuth成功・登録完了を比較できる。新規作成ボタンのクリック数と登録先の選択数を比較でき、選択数は `hosting_provider` ごとに集計できる。参加CTAの表示とクリックは共通の件数として参照できる

<a id="seo-11"></a>

### Requirement: SEO-11 OAuthセッション終了の計測

クライアントは、手動ログアウト、トークン更新拒否によるセッション喪失、その他のセッション喪失を区別して、SEO-08の送信条件でUmamiに記録しなければならない（MUST）。イベントは端末に保存されていたセッションの削除が成立した時点で、削除を実行したタブから対象の種類を1回だけ送る。イベントには固定の分類と既存の診断項目を使う。ログインし直した同じアカウントの古いセッションを、認可からの戻りで新しいものに置き換えるための削除は、セッションの喪失に数えてはならない（MUST NOT）。

OAuth診断イベント（SEO-14の5種類）には、失敗を切り分けるための次の項目を付ける（MUST）。値は下の固定値だけとし、当てはまらない・分からないときは `null` とする。

| 項目            | 内容                                               | 値                                                                                                                                                                                                                    |
| --------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stage`         | 失敗した段階                                       | `identity`（アカウントと認可サーバーの対応の確認）・`metadata`（サーバーの情報の取得）・`storage`（端末の保存領域）・`assertion`（署名の取得）・`token`（トークンの要求）・`callback`（認可からの戻りの処理そのもの） |
| `oauthError`    | 認可サーバーが返した `error`                       | `invalid_grant` などの許可リスト。リストに無い値は `other`                                                                                                                                                            |
| `reason`        | 認可サーバーの説明文を分類したもの                 | `replayed`・`auth-mismatch`・`expired`・`invalid-token`・`other`                                                                                                                                                      |
| `storedSession` | 失敗の後も、保存したセッションが端末に残っているか | `true`・`false`                                                                                                                                                                                                       |

AUTH-02とAUTH-05は認証状態の復元とサインアウトの動作を、MOD-05は日英の法的文書の更新日を定める。

#### Scenario: 手動ログアウトが成立する

- **WHEN** 利用者がログアウトを選び、端末に保存されていたセッションの削除が成立する
- **THEN** `oauth_sign_out` を送る。認可サーバーでの失効処理が失敗した場合も、端末での削除が成立すれば同じイベントを送る

#### Scenario: アカウントデータ削除に伴う終了

- **WHEN** アカウントデータの削除処理からサインアウトし、セッションが削除される
- **THEN** このサインアウトに対してセッション終了の計測イベントを送らない

#### Scenario: トークン更新拒否でセッションを失う

- **WHEN** 更新要求に対する `invalid_grant` 応答が原因で保存済みセッションが削除される
- **THEN** `oauth_session_refresh_rejected` を送る。`failure` は、同じページを開いている間に同じアカウントの更新が一時的に失敗していた（AUTH-23）なら `refresh-rejected-after-transient`、それ以外は `refresh-rejected` とする

#### Scenario: その他の理由でセッションを失う

- **WHEN** 手動ログアウト、データ削除に伴うサインアウト、または更新拒否に該当しない理由で保存済みセッションが削除される
- **THEN** `oauth_session_lost_other` を送る

#### Scenario: 通知の受信または既に削除済み

- **WHEN** 別タブでの削除通知を受け取る、または競合した処理が保存済みセッションの消失を後から検出する
- **THEN** 該当タブの認証状態を同期し、セッション終了の計測イベントを追加しない

#### Scenario: セッションの削除に至らない

- **WHEN** トークン更新が通信障害から復旧する、保存済みセッションが最初から存在しない、または削除が成立しない
- **THEN** セッション終了の計測イベントを送らない

#### Scenario: 計測項目と旧イベント

- **WHEN** クライアントがセッション終了の計測イベントを送る
- **THEN** DID、ハンドル、トークン、エラー原文、新たな識別子を含めず、旧 `oauth_session_deleted` の追加送信もしない

#### Scenario: ログインし直して古いセッションを置き換える

- **WHEN** 端末にセッションが残っているアカウントでログインし直し、認可からの戻りで古いセッションが新しいものに置き換わる
- **THEN** セッション終了の計測イベントも、置き換えを示す別のイベントも送らない

#### Scenario: 更新の拒否の理由を分類する

- **WHEN** 認可サーバーが、使い終えた更新トークンの再利用を理由に `invalid_grant` で更新を拒否する
- **THEN** `oauth_session_refresh_rejected` に `stage: token`・`oauthError: invalid_grant`・`reason: replayed`・`storedSession: false` を付けて送る。説明文の原文は送らない

#### Scenario: 説明文が分類に当てはまらない

- **WHEN** 認可サーバーの説明文が、知っている分類のどれにも当てはまらないか、付いていない
- **THEN** `reason` を `other` とし、説明文は送らない

#### Scenario: 理由の分からない失敗で確認を続ける

- **WHEN** 起動時の復元が理由の分からない失敗で終わり、保存したセッションが残っているので確認を続ける（AUTH-02）
- **THEN** 案内を出す時点で `oauth_restore_failed` を `storedSession: true` で1回送り、やり直しのたびには送らない。その後に復元できたら `oauth_restore_recovered` を、セッションが使えないと分かって確認を終えたら `oauth_restore_failed` を送る

#### Scenario: 認可からの戻りの失敗

- **WHEN** 認可からの戻りの処理の途中で、署名の取得やトークンの要求など、ほかの段階が失敗する
- **THEN** `stage` は `callback` ではなく、失敗した段階とする。どのアカウントの失敗か決められないので `storedSession` は `null` とする

<a id="seo-12"></a>

### Requirement: SEO-12 シェア操作の計測

SEO-08の送信条件の範囲で、UI-13のシェアの操作と、UI-18の「Nagiに投稿」「画像を保存」、ゲストのおみくじ（SEASON-29）の「画像を保存」が押されたことをUmamiに `share_click` として送らなければならない（MUST）。宛先は `destination`（許可値 `nagi`・`bluesky`・`x`・`copy_link`・`save_image`）、シェアの種類は `share_kind`（許可値 `advent`・`wrapped`・`omikuji`・`name_card`・`bot_now`・`blog`・`news`）で記録する。ポストのメニューのURLのコピー（FEED-16・BSKY-17）は計測しない。

#### Scenario: シェアの操作を押す

- **WHEN** 本番で、Do Not Trackを送らないブラウザからシェアの操作を押す
- **THEN** `share_click` を、押した画面の固定ルートID、`destination`、`share_kind` つきで1回送る。リンクのコピーに失敗しても押したことは計上する

#### Scenario: 読み物のページでシェアの操作を押す

- **WHEN** ブログ個別・ニュース個別でシェアの操作を押す
- **THEN** `share_kind` をそれぞれ `blog`・`news` として送る

#### Scenario: いまのbotたんの画像をNagiに投稿・保存する

- **WHEN** 本番で、Do Not Trackを送らないブラウザから、いまのbotたんの「Nagiに投稿」または「画像を保存」を押す
- **THEN** `share_click` を `share_kind` が `bot_now`、`destination` が `nagi` または `save_image` で1回送る。ログイン画面へ移っても、投稿をやめても押したことは計上する

#### Scenario: シェア計測の送信項目

- **WHEN** `share_click` を送る
- **THEN** 共有するURL、シェアの文、画像、状態のラベル、時刻、DID、ハンドル、動的パスの値は送らない

#### Scenario: Umamiが読み込まれていない

- **WHEN** サイトIDが未設定、本番以外のホスト、またはDo Not Trackが有効な環境でシェアの操作を押す
- **THEN** 計測を送らず、シェアの操作は通常どおり動く

<a id="seo-13"></a>

### Requirement: SEO-13 投稿インテントの文面を解析へ送らない

投稿インテント（POST-14）の `/compose` を開いたとき、アクセス解析へクエリ文字列とハッシュを送ってはならない（MUST NOT）。

#### Scenario: 文面付きで開く

- **WHEN** 本番で `/compose?text=...` を開く
- **THEN** 解析にはページのパスだけを送り、文面は送らない

<a id="seo-14"></a>

### Requirement: SEO-14 OAuth診断の認可からの経過日数

クライアントは、OAuthのフル認可が完了した時刻をアカウントごとに端末へ記録し、OAuth診断イベント（`oauth_sign_out`・`oauth_session_refresh_rejected`・`oauth_session_lost_other`・`oauth_restore_failed`・`oauth_restore_recovered`）に、対象アカウントの認可からの経過日数を `daysSinceAuthorized` として付けなければならない（MUST）。値は0.1日単位で切り捨て、365日を上限とする。記録が無い場合は `null` とする。フル認可はcallbackでセッションを得たときとし、保存済みセッションの復元やトークンの更新では記録を改めない。

#### Scenario: 認可を経てセッションを得る

- **WHEN** 利用者が認可画面で許可し、callbackでセッションを得る（ログイン、アカウント作成、権限の追加の同意を含む）
- **THEN** そのアカウントの認可完了時刻を現在時刻で記録し直す

#### Scenario: 復元とトークン更新

- **WHEN** 保存済みセッションを復元する、またはトークンを更新する
- **THEN** 認可完了時刻を変えない

#### Scenario: 認可から13日後に更新が拒否される

- **WHEN** 認可から13.5日後に、更新要求への `invalid_grant` 応答で保存済みセッションが削除される
- **THEN** `oauth_session_refresh_rejected` に `daysSinceAuthorized: 13.5` を付けて送る

#### Scenario: 記録より前に認可したセッション

- **WHEN** この記録を始める前に認可したセッション、または記録を保存できなかったセッションで診断イベントを送る
- **THEN** `daysSinceAuthorized` を `null` として送る

#### Scenario: callbackでの失敗

- **WHEN** callbackの処理に失敗して `oauth_restore_failed` を送る
- **THEN** 以前のアカウントの記録を使わず、`daysSinceAuthorized` を `null` とする

#### Scenario: ログアウトと端末からの取り外し

- **WHEN** 利用者がログアウトする、アカウントデータの削除でサインアウトする、またはアカウントを端末の一覧から外す
- **THEN** 終了の計測を送った後に、そのアカウントの認可完了時刻を端末から消す

#### Scenario: 経過日数の送信項目

- **WHEN** 認可からの経過日数を付けて診断イベントを送る
- **THEN** 経過日数の数値だけを送り、認可の時刻、DID、ハンドルは送らない

<a id="seo-15"></a>

### Requirement: SEO-15 Push購読の状態遷移の計測

クライアントは、この端末のPush購読の状態遷移を、SEO-08のOAuth診断と同じ送信条件でUmamiに記録しなければならない（MUST）。イベントの種類は購読 `push_subscribed`、解除 `push_unsubscribed`、消失の検出 `push_subscription_lost`、サーバー側の無効化の検出 `push_server_invalidated`、自動の購読し直し `push_subscription_repaired` とする。各イベントには通知の許可状態 `permission`（`granted`・`denied`・`default`）と表示モード `display` を付ける。Umamiのページ欄は固定パス `/push` とする。

#### Scenario: Pushをオンにする

- **WHEN** 設定画面でPushをオンにし、AppViewへの登録まで成功する
- **THEN** `push_subscribed` を送り、ブラウザの購読を新しく作ったかどうかを `created` に付ける

#### Scenario: 設定でPushをオフにする

- **WHEN** 設定画面でPushをオフにし、ブラウザの購読が外れる
- **THEN** `push_unsubscribed` を `trigger: 'settings'` で送る

#### Scenario: ログアウトや取り外しで購読が外れる

- **WHEN** ログアウトまたはアカウントの取り外しで、この端末に登録が残らなくなり、ブラウザの購読が外れる
- **THEN** `push_unsubscribed` を `trigger: 'account_removed'` で送る。ほかのアカウントの登録が残り、購読を外さない場合は送らない

#### Scenario: ブラウザの購読が消えている

- **WHEN** 起動・復帰時の確認で、この端末にAppViewへ登録したアカウントの記録があるのに、ブラウザの購読が無い
- **THEN** 登録の解除を始める前に `push_subscription_lost` を1回送り、登録していたアカウント数（5を上限）を `installations` に付ける。登録の記録も無い場合は送らない

#### Scenario: サーバー側で購読が無効になっている

- **WHEN** 端末固有のcapabilityで購読を更新したとき、AppViewが `invalid_capability` として拒否する
- **THEN** `push_server_invalidated` を送り、従来どおり認証済みの経路で登録し直す

#### Scenario: 消えた購読を自動で購読し直す

- **WHEN** 同期で、ブラウザの購読が無い端末をPushの意思（NOTIFY-15）にもとづいて購読し直し（NOTIFY-16）、AppViewへの登録まで成功する
- **THEN** `push_subscription_repaired` を1回送る。項目は `permission` と `display` だけとし、同期の契機（起動・ログイン・アカウントの切り替え・画面の復帰）は区別しない

#### Scenario: 購読し直しに失敗する

- **WHEN** 購読し直しか、その後のAppViewへの登録が失敗する
- **THEN** `push_subscription_repaired` を送らない。失敗は計測しない

#### Scenario: Pushの計測項目

- **WHEN** Push購読の状態遷移のイベントを送る
- **THEN** DID、ハンドル、Pushのendpointと鍵、installationの識別子とcapability、エラー原文は送らない

<a id="seo-16"></a>

### Requirement: SEO-16 Previewのnoindex

`develop` ブランチのPreview（https://nagi-dev.suibari.com）は、検索結果に載せてはならない（MUST NOT、2026-12-22 オーナー決定）。このホストのすべてのレスポンスに、noindexを含む `X-Robots-Tag` を付ける。Previewは公開で到達できる検証用の環境であり、noindexはアクセス制限ではない。本番ホストのヘッダーは変えない。

#### Scenario: nagi-devのページを取得する

- **WHEN** https://nagi-dev.suibari.com の任意のパス（トップ、生成済みの記事、/client-metadata.json を含む）を取得する
- **THEN** レスポンスに noindex を含む `X-Robots-Tag` が付く

#### Scenario: 本番のページを取得する

- **WHEN** https://nagi.suibari.com の生成済みの記事を取得する
- **THEN** ホスト条件のnoindexは付かず、従来どおり索引できる

<a id="seo-17"></a>

### Requirement: SEO-17 PreviewのPush・共有URL・アクセス解析

PreviewではPushを無効にしなければならない（MUST、2026-12-22 オーナー決定）。Previewのビルドは `PUBLIC_VAPID_KEY` を空にし、Push購読を作らない。本番の購読を上書き・重複させない。

Previewで開いているoriginから作る共有URLは、`nagi-dev.suibari.com` になってよい（2026-12-22 オーナー決定）。canonical・OGPの画像・sitemap・お知らせの絶対URLは本番originのままとし、Previewのoriginにしてはならない（MUST NOT）。アクセス解析はSEO-08の条件に従い、Previewの利用をUmamiの集計に含めない。

#### Scenario: PreviewでPushの設定を開く

- **WHEN** Previewで通知の設定を開く
- **THEN** Pushを使えない環境として扱い、購読を作らない

#### Scenario: Previewでシェアする

- **WHEN** nagi-devでふりかえりのシェアのリンクをコピーする
- **THEN** リンクは `https://nagi-dev.suibari.com` で始まる。リンク先のcanonicalとOGPの画像は本番originを指す

<a id="seo-18"></a>

### Requirement: SEO-18 ハッシュの無い静的ファイルのキャッシュ

配信は、ファイル名に内容のハッシュを持たない次のファイルに、種類ごとに決めた期間のキャッシュを許さなければならない（MUST、2026-12-24 オーナー決定、#528）：`static/` の画像・フォント・音声、起動時に読む `theme-init.js` と `auth-init.js`、`robots.txt` とWebアプリのマニフェスト、OAuthのクライアントメタデータ（`/client-metadata.json`）とAndroidのアプリリンクの宣言（`/.well-known/assetlinks.json`）。Service Worker（`/service-worker.js`）、公開の環境変数（`/_app/env.js`）、HTMLには付けてはならない（MUST NOT）。対象のパスにファイルが無いときは、どのキャッシュにも保存させない404を返す。

同名のまま内容を差し替えると、期間が過ぎるまで古い版が届くことがある。画像・フォント・音声を差し替えるときは、ファイル名を変える。

#### Scenario: 画像を繰り返し読み込む

- **WHEN** 同じアイコンや画像を、期間内に再び読み込む
- **THEN** ブラウザと前段のCDNは保存した版を使い、配信元へ再検証しない

#### Scenario: Service Workerと環境変数

- **WHEN** 新しい版をデプロイした後に、`/service-worker.js` や `/_app/env.js` を取得する
- **THEN** 長期のキャッシュは付かず、従来どおり新しい版を検知できる

#### Scenario: 対象のパスにファイルが無い

- **WHEN** 存在しない画像のパスや、デプロイの切り替わりの間にまだ無いファイルを取得する
- **THEN** `no-store` の404を返し、その404をキャッシュに残さない

<a id="seo-19"></a>

### Requirement: SEO-19 共有画像の描画サービスと劣化

共有画像（プロフィール・投稿・アドベント・ふりかえり・おみくじのカード）は、配信の前段（Vercelの関数、移行後はCloudflare Worker）ではなく、別ホストのOG描画サービスで描かなければならない（MUST、2026-12-24 オーナー決定）。サービスはAppViewとは別のプロセス・別のリポジトリの位置（このリポジトリの `og/`）に置き、描画に要るデータはAppViewの公開APIから取る。描画の内容・非公開の境界（SEO-03）・取得先の制限（SEO-04）・キャッシュのヘッダーは前段で描いていたときと同じにする。

サービスは前段だけが知る鍵を持たない要求に描画してはならない（MUST NOT）。同時に描く枚数と待ちの件数に上限を置き、上限を超えた要求と受け付けから締め切り（既定4.5秒）を過ぎた要求は描画を待たずに失敗を返す。

前段は、サービスが5秒以内に応答しない・失敗を返す・届かない・設定が無いとき、共有画像の要求を既定の共有画像（`/nagi_ogp.jpg`）への307にしなければならない（MUST）。この307はどのキャッシュにも保存させない。サービスの停止はNagiの他の配信（静的ページ・`/api/spa`・AppView）を止めてはならない（MUST NOT）。

#### Scenario: サービスが描けたとき

- **WHEN** 公開のプロフィールのカード画像を要求する
- **THEN** 前段は鍵を付けてサービスへ問い合わせ、サービスが描いたPNGとキャッシュのヘッダーをそのまま返す

#### Scenario: サービスが止まっているとき

- **WHEN** サービスのホストが止まっている間に投稿のカード画像を要求する
- **THEN** 5秒以内に既定の共有画像への307が返り、その応答は保存されない。スレッドのページ自体は従来どおり開ける

#### Scenario: 混んでいるとき

- **WHEN** 同時描画の枠と待ちが埋まっている間にカード画像を要求する
- **THEN** サービスは描かずにすぐ失敗を返し、前段は既定の共有画像への307を返す

#### Scenario: 鍵の無い直接の要求

- **WHEN** サービスの公開ホスト名へ鍵を付けずにカードを要求する
- **THEN** サービスは描かずに403を返す

#### Scenario: 引数が不正・非公開の投稿

- **WHEN** 不正なDIDや、こっそり投稿のカードを要求する
- **THEN** 従来どおりカードの処理が既定の共有画像への307を返し、前段はそれをそのまま返す

<a id="seo-20"></a>

### Requirement: SEO-20 Cloudflare Workersでの配信

Cloudflare Workers（Freeプラン）で配信するときも、Vercelで配信していたときと同じURL・状態・ヘッダーで応答しなければならない（MUST、2026-12-24 オーナー決定、#532）。移行の間は `vercel.json` の rewrites・redirects・headers を唯一の表とし、静的アセットには `_headers`・`_redirects` に写し、アセットに無い要求はWorkerが同じ表で扱う。Workerの応答にも同じheadersの規則を付ける。生成済みのファイルは常にrewriteより優先する。ビルドに無い `/_app/immutable/` のファイルは、保存させない404にする。生成済みのブログ記事は、パスに `:` を含んだまま開ける。

Workerは描画を行わず、共有画像はSEO-19の描画サービスへ中継する。Workerから描画サービスとAppViewのblobへの取得は、画像だけをエッジに保存し、失敗と既定画像への307は保存しない。Workers Paid・Workers Cacheは使わない（2026-12-24 オーナー決定）。本番の切り替えはWorkerのroute（失敗時はVercelへ流す設定）で行い、DNSは変えない。

#### Scenario: アプリ専用ルート

- **WHEN** Workersで配信している本番で /feed を開く
- **THEN** 200.html を返し、Vercelのときと同じ X-Robots-Tag とセキュリティのヘッダーが付く

#### Scenario: 生成済みのブログ記事

- **WHEN** /blog/did:plc:…/<rkey> の生成済み記事を開く
- **THEN** 転送なしで生成済みのHTMLを返す。生成されていない記事は /api/spa と同じOGP付きのshellを返す

#### Scenario: デプロイの切り替わり中に古いチャンクを読む

- **WHEN** ビルドに無い /_app/immutable/ のファイルを要求する
- **THEN** Cache-Control・CDN-Cache-Control・Cloudflare-CDN-Cache-Control が no-store の404を返す

#### Scenario: Freeの上限を超えた

- **WHEN** その日のWorkerの起動回数がFreeプランの上限を超える
- **THEN** routeの設定により、要求はWorkerを通らずにVercelの配信へ流れる（Vercelを残している間）

<a id="seo-22"></a>

### Requirement: SEO-22 外部へ告知するページのリンクカード

外部のサービスで告知するページのURLは、JavaScriptを実行しない取得でも、初期HTMLに `title`・`description`・`og:title`・`og:description`・`og:url`・`og:image` を持たなければならない（MUST、2027-01-01 オーナー決定）。そのために、`/api/spa?kind=...` でshellに差し込むか、プリレンダする。shellをそのまま返す `/200` へのrewriteのまま告知してはならない（MUST NOT）。問い合わせで差し込みの種類（`kind`）を変えられてはならない（MUST NOT）。索引の可否（SEO-01）は変えない。

初凪のページ（`/hatsunagi`）は差し込みで満たす。文はおみくじ1枚の公開ページ（SEASON-12）と同じものを使い、画像はサイト共通の画像にする。`og:url` は問い合わせの無い `https://nagi.suibari.com/hatsunagi` とする。

#### Scenario: 初凪のページを告知する

- **WHEN** リンクカードの取得側が、JavaScriptを実行せずに `/hatsunagi` を取得する
- **THEN** 200の初期HTMLに、初凪の `title`・`description`・`og:title`・`og:description` と、`og:url`・`og:image` がある

#### Scenario: 流入元の問い合わせを付けて告知する

- **WHEN** 取得側が `/hatsunagi?utm_source=x` を取得する
- **THEN** 問い合わせの無いURLと同じ初期HTMLを返す

#### Scenario: 英語のリンクを告知する

- **WHEN** 取得側が `/hatsunagi?lang=en` を取得する
- **THEN** `title`・`description`・`og:title`・`og:description` が英語になる

#### Scenario: プレビューのURLを取得する

- **WHEN** 取得側が `/hatsunagi?preview=1` を取得する
- **THEN** `/hatsunagi` と同じ初期HTMLを返し、プレビューの中身は含めない

## 参照資料

### 外部資料

| 資料                                                                                                                   | この機能で参照する理由                         |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| [SvelteKit — adapter-static](https://svelte.dev/docs/kit/adapter-static)                                               | プリレンダとSPA fallbackを組み合わせる配信構成 |
| [Google Search Central — robots meta tag](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag) | robots metaとX-Robots-Tagによる索引制御        |
| [Standard.site — Introduction](https://standard.site/docs/introduction/)                                               | publicationとdocumentによる長文公開の全体像    |
| [Umami — Tracker configuration](https://docs.umami.is/docs/tracker-configuration)                                      | トラッカーの属性（除外・DNT・ドメイン限定）    |
| [Umami — Event data](https://docs.umami.is/docs/event-data)                                                            | 認証経路とCTA設置ページの属性別集計            |
| [Umami — Metric definitions](https://docs.umami.is/docs/metric-definitions)                                            | Cookieを使わない訪問者・セッションの判定方法   |
| [Vercel — Project configuration: headers](https://vercel.com/docs/project-configuration#headers)                       | 静的ファイルへのCache-Controlの付け方          |

リンクの到達先と対象を2026-11-11に確認した。外部の説明は更新されるため、本リポジトリ固有の制約と外部仕様を区別する。現行実装の基準はこの文書の要件とし、外部仕様への追従で振る舞いを変える場合は差分を記録する。

### 関連する内部資料

- [設計判断](design.md)：採用理由、互換条件、失敗時の考え方。
- [導入時コメント原文](../../reference/comment-snapshot/seo-deployment.md)：基準コミットの出典を全件保存した履歴資料。
- [認証・セッション・姉妹アプリ連携](../auth-session/spec.md)：連携する機能の要件。
- [standard.site記事公開・ブログ表示](../blog-publication/spec.md)：連携する機能の要件。
- [ニュース・年表](../news-chronicle/spec.md)：連携する機能の要件。
- [モデレーション・年齢・通報](../moderation-privacy/spec.md)：連携する機能の要件。
