# Spec Delta

## MODIFIED Requirements

### Requirement: SEO-08 アクセス解析の送信範囲

本番環境では、Cookieを使わないアクセス解析としてVercel Web AnalyticsとUmami Cloudへページの閲覧を送らなければならない（MUST）。UmamiはサイトIDが設定された本番ビルドを本番ホストで開いたときだけ読み込む。Umamiへは、URLのクエリ文字列とハッシュを送ってはならない。参照元は送る。解析の訪問者を利用者のDIDやアカウントと結び付けてはならない。ブラウザがDo Not Trackを送っている場合はUmamiへ送らない。CSPは、Umamiのトラッカーの配信元だけを外部のscriptとして許可する。送信先と送信内容を変えるときは、プライバシーポリシーの記述を同時に改める。

Umamiで参加CTAと新規作成ボタンのクリック、登録先の選択、認証受付から登録完了までの各段階を集計する（MUST）。ログイン画面で経路を選んだ後のイベントには `auth_path` を付ける。許可値はハンドル経由の `existing_account` とアカウント作成経由の `create_account` とする。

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
- **THEN** 同じ項目をVercelとUmamiの両方へ送り、Umamiが読み込まれていなければ失敗せずに省く

#### Scenario: ゲスト向け参加CTA

- **WHEN** 未ログインの閲覧者が参加CTAを押す
- **THEN** Umamiに `signup_cta_click` を送る

#### Scenario: アカウント作成ボタンのクリック

- **WHEN** 未ログインが確定した利用者が「アカウント作成」を押して登録先の選択欄を開く
- **THEN** `signup_create_account_click` を `auth_path=create_account` 付きで1回送る。認証操作受付とOAuth開始はこの時点では送らず、「戻る」自体も計上しない

#### Scenario: 登録先の選択

- **WHEN** 未ログインが確定した利用者の登録先の選択を受け付ける
- **THEN** `signup_hosting_provider_select` を `auth_path=create_account` と許可値の `hosting_provider` 付きで1回送る。現時点の許可値は `bluesky` とする。認可URL取得の成否にかかわらず選択を計上する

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

### Requirement: SEO-10 CTA設置ページ別の登録イベント

SEO-08の登録計測に加え、Umamiで参加CTAの画面内表示を計測し、CTAが置かれていた画面の種別で、表示・クリック・新規作成ボタンのクリック・登録先の選択・認証操作受付・OAuth開始・OAuth成功・登録完了を集計できなければならない（MUST）。

参加CTAの設置ページ種別は `cta_page_type` で記録しなければならない（MUST）。許可値は `home`（トップのランディング）、`about`（紹介）、`feed`（フィードと旧フィードURL）、`thread_detail`（投稿詳細）、`blog_list`（ブログ一覧）、`blog_detail`（ブログ個別）、`news_list`（ニュース一覧）、`news_detail`（ニュース個別）、`other`（その他の画面にある共通CTA）、`unattributed`（クリック元を引き継いでいない認証）とする。

#### Scenario: 参加CTAの表示

- **WHEN** 未ログイン確定後、前面のタブで計測対象のCTAリンクがビューポートに入る
- **THEN** そのページ表示で最初の1回だけ、`signup_cta_impression` を設置ページ種別付きで送る。同じ表示中の再スクロール、複数CTA、ハッシュだけの移動では追加しない

#### Scenario: 共通CTAの計測範囲

- **WHEN** ランディングの主CTAと末尾、紹介ページの主CTAと末尾、フィードの歓迎カードとゲスト投稿後の登録案内、スレッド・ブログ・ニュース個別の共通紹介、または共通サイドバーのログイン・参加CTAが表示される
- **THEN** CTAの表示とクリックを設置ページに計上する。ログイン専用リンクと操作に伴う認証リダイレクトは参加CTAとして扱わない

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
