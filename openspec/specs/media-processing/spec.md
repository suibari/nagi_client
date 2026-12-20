# 画像・GIF・動画・リンクカード

## Purpose

### 機能概要

投稿に画像・アニメーションGIF・動画・リンクの紹介カードを添え、読む側で安定して表示・再生できるようにする。端末の容量や処理時間を抑えつつ、変換中の状態と再試行できる失敗を分かりやすく伝える。

画像処理とプレビューは主にブラウザ、動画変換と配信はBlueskyの動画サービス、保存先は本人PDSである。記事・通常投稿・3行日記の容量や枚数はそれぞれの契約に従う。

### 機能一覧

| 機能                   | 役割・利用者ができること                               | 詳細要件                                      |
| ---------------------- | ------------------------------------------------------ | --------------------------------------------- |
| ファイル選択と添付制限 | 画像・動画を振り分け、投稿形式ごとの枚数・容量を守る。 | [MEDIA-01](#media-01)                         |
| 画像・GIF圧縮          | 画質と待ち時間、端末負荷のバランスを取って変換する。   | [MEDIA-02](#media-02)                         |
| 動画送信・変換         | 添付時に開始し、投稿できる状態まで進捗を示す。         | [MEDIA-03](#media-03) / [MEDIA-04](#media-04) |
| 動画再生               | HLSを再生し、複数動画の同時発音を防ぐ。                | [MEDIA-05](#media-05)                         |
| リンクカード           | URLから紹介情報を取り、取得失敗でも投稿を継続できる。  | [MEDIA-06](#media-06)                         |
| プレビューの片付け     | 取り外したファイルの送信を止め、Object URLを解放する。 | [MEDIA-03](#media-03) / [MEDIA-06](#media-06) |
| 一覧の縮小版表示       | 一覧のカバーとアバターをCDNの縮小版で軽く読む。        | [MEDIA-07](#media-07)                         |

### 主な利用の流れ

1. 画像ボタンや貼り付けからファイルを選ぶ。
2. 画像は圧縮・プレビューし、動画は送信と変換を開始する。リンクはメタデータを取得する。
3. 変換完了と制約を確認して、投稿の添付データとして保存する。
4. 閲覧時は画像やHLS動画を表示する。一覧のカバーとアバターは縮小版で読み、取得できなければ原寸に戻す。取り外し・差し替え時は不要な処理とURLを片付ける。

この文書は現行クライアントの振る舞いを整理する。設計判断は [design.md](design.md)、導入時の証跡は [コメント原文](../../reference/comment-snapshot/media-processing.md)、既知の不整合は [known-gaps.md](../../known-gaps.md) に分けて記録する。シナリオは確認条件であり、全外部環境での実行合格を示すものではない。

## Requirements

<a id="media-01"></a>

### Requirement: MEDIA-01 添付の容量と組み合わせ

通常投稿の画像は4枚、動画は1本までとし両者の併用を認めなければならない（MUST）。記事の画像枚数には同じ上限を掛けない。通常画像と記事カバーの圧縮上限を区別し、coverImageは1MB未満に収める。TriLinesの行画像の上限は別契約とする。

#### Scenario: 画像4枚と動画

- **WHEN** 動画をまだ持たない通常投稿へ動画を加える
- **THEN** 画像上限だけで動画選択を禁止しない

#### Scenario: 記事カバー

- **WHEN** ヘッダー画像を追加する
- **THEN** 通常添付より強く圧縮し、先頭かつheader印で管理する

<a id="media-02"></a>

### Requirement: MEDIA-02 GIFの品質と端末保護

GIFはフレームを間引かず、色数と寸法を段階調整しなければならない（MUST）。2MB以下に達したら追加の高画質化をせず、出力サイズから無効な試行を飛ばし、最終試行は最小設定とする。過大なデコード入力を止め、透過は二値のまま維持する。

#### Scenario: 早期成功

- **WHEN** 途中の圧縮で2MB以下になる
- **THEN** それ以上の試行をせず結果を返す

#### Scenario: 透過GIF

- **WHEN** 画像を縮小する
- **THEN** 透明境界を半透明の色へ変えない

<a id="media-03"></a>

### Requirement: MEDIA-03 動画送信のライフサイクル

動画は添付時にvideo.bsky.appへの送信・変換を開始し、readyまで投稿を禁止しなければならない（MUST）。形式・300MB上限・長さ・デコード可否・残り枠を確認する。upload limitsとupload videoのservice authのaudを混同しない。取り外し・差し替えで中止しObject URLを解放する。送信の失敗は「動画を送信できませんでした。」に続けてUI-24の分類で伝え、「通信状態を確認して」と一律に出してはならない（MUST NOT）。接続できない／サーバー障害では、動画の送信先か、送信の許可を出す利用者のサーバーをUI-26に従って名指しする。

#### Scenario: 変換中

- **WHEN** blobがまだ返らない
- **THEN** 投稿ボタンを有効にしない

#### Scenario: モーダルを閉じる

- **WHEN** 動画送信が継続中
- **THEN** 送信を続け、ページ再読込やタブ終了では離脱確認を出す

#### Scenario: 動画の送信先に届かない

- **WHEN** 端末はオンラインで、video.bsky.app への動画の送信が応答の無いまま失敗する
- **THEN** 「動画を送信できませんでした。Blueskyのサーバー（video.bsky.app）に接続できないため、時間をおいて、もう一度お試しください。」を表示し、送り直せる

<a id="media-04"></a>

### Requirement: MEDIA-04 進捗と動画サービス互換

送信中だけ実バイト数による%を示し、変換・仕上げは段階表示にしなければならない（MUST）。平らなjobStatus応答と409の既存jobを扱い、一時的なpoll失敗では続行する。再利用blobがPDSから消えていれば投稿前に止める。

#### Scenario: 同じ動画を再送

- **WHEN** uploadVideoが409とjobIdを返す
- **THEN** 失敗と決めつけず既存の変換結果を確認する

#### Scenario: 前の投稿を削除済み

- **WHEN** 既存blobがPDSに存在しない
- **THEN** 保存時のBlobNotFoundになる前に選び直しを案内する

<a id="media-05"></a>

### Requirement: MEDIA-05 HLS再生と音の競合

MSE対応ブラウザはhls.jsを優先し、MSE無しだけ組み込みHLSを利用しなければならない（MUST）。新しい動画の再生時は前の動画を止める。hls.js利用時の一時的なvideo要素エラーだけで停止しない。縦動画は高さを抑える。

#### Scenario: Chromeのmaybe

- **WHEN** canPlayTypeがHLSにmaybeを返すがMSEがある
- **THEN** リダイレクト失敗を避けhls.jsを選ぶ

#### Scenario: 動画を切替

- **WHEN** 別の動画を再生する
- **THEN** 同時に音が鳴らない

<a id="media-06"></a>

### Requirement: MEDIA-06 URLとメタデータのフォールバック

リンクカードはhttp(s)だけをリンクにしなければならない（MUST）。メタデータ取得とCardybの両方が失敗してもホスト名で表示し、投稿を塞がない。記事はURL単独行にカードを置き、消した行のカードを末尾に再出現させない。Object URLは自分が生成したものだけ解放する。

#### Scenario: 危険scheme

- **WHEN** カードURIがjavascript:である
- **THEN** クリック不能のカードとして描画する

#### Scenario: メタデータ失敗

- **WHEN** 取得先とフォールバックが応答しない
- **THEN** ホスト名を残して投稿可能にする

<a id="media-07"></a>

### Requirement: MEDIA-07 一覧の画像は縮小版で読む

ブログカードのカバーとアバターは、AppView の blob（`/api/blob/<did>/<cid>`）を指すとき、Bluesky の画像CDNの縮小版（`https://cdn.bsky.app/img/<preset>/plain/<did>/<cid>@jpeg`）で表示しなければならない（MUST）。カバーは `feed_thumbnail`、アバターは大サイズで `avatar`、それ以外で `avatar_thumbnail` を使う。Bluesky の API が返す原寸寄りのアバター（`cdn.bsky.app/img/avatar/…`）も、大サイズ以外では `avatar_thumbnail` で表示する。縮小版を取得できなければ、その画像だけ元の URL に切り替える。記事ページの本文・カバー、投稿の画像と拡大表示、編集、クロスポスト、カード画像の描画には縮小版を使わず、元の URL のままにする。

#### Scenario: ブログ一覧のカバー

- **WHEN** ブログ一覧または検索結果のブログカードにカバー画像がある
- **THEN** CDN の `feed_thumbnail` の URL で表示し、AppView の原寸 blob は読まない

#### Scenario: 一覧のアバター

- **WHEN** フィードや一覧で AppView の blob を指すアバターを表示する
- **THEN** CDN の `avatar_thumbnail` の URL で表示する
- **AND** プロフィール見出しの大きいアバターは CDN の `avatar` の URL で表示する

#### Scenario: 縮小版を取得できない

- **WHEN** CDN が縮小版を返さない（PDS に届かない、CDN 側で配信されない など）
- **THEN** その画像を元の URL（AppView の `/api/blob`）で表示し直す
- **AND** 他の画像の縮小版の表示は続ける

#### Scenario: blob 以外の画像

- **WHEN** 画像の URL が AppView の blob でも Bluesky CDN のアバターでもない
- **THEN** URL を変えずにそのまま表示する

#### Scenario: 原寸を使う画面

- **WHEN** 記事ページの本文・カバー、投稿の画像や拡大表示、編集画面、クロスポスト、カード画像の描画で画像を扱う
- **THEN** 縮小版の URL を使わず、元の URL を使う

## 参照資料

### 外部資料

| 資料                                                                            | この機能で参照する理由                       |
| ------------------------------------------------------------------------------- | -------------------------------------------- |
| [AT Protocol — Images and Video](https://atproto.com/guides/images-and-video)   | 画像・動画blobの保存と配信の関係             |
| [AT Protocol — Blobs](https://atproto.com/specs/blob)                           | 添付のBlobRef、CID、参照レコードと保持の関係 |
| [MDN — Canvas API](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API) | 保存・共有画像のブラウザ内描画               |
| [AT Protocol — Images and Video](https://atproto.com/guides/images-and-video)   | CDNによる画像の縮小・変換配信（MEDIA-07）    |

リンクの到達先と対象を2026-11-11に確認した。外部の説明は更新されるため、本リポジトリ固有の制約と外部仕様を区別する。現行実装の基準はこの文書の要件とし、外部仕様への追従で振る舞いを変える場合は差分を記録する。

### 関連する内部資料

- [設計判断](design.md)：採用理由、互換条件、失敗時の考え方。
- [導入時コメント原文](../../reference/comment-snapshot/media-processing.md)：基準コミットの出典を全件保存した履歴資料。
- [投稿・編集入力・下書き](../post-composer/spec.md)：連携する機能の要件。
- [standard.site記事公開・ブログ表示](../blog-publication/spec.md)：連携する機能の要件。
- [日記・気分・3行日記](../diary-trilines/spec.md)：連携する機能の要件。
