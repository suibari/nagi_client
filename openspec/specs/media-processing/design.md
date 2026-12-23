# 画像・GIF・動画・リンクカード：設計判断

## この文書の役割

[spec.md](spec.md) が定める振る舞いについて、課題・採用判断・理由と制約を説明する。実装の行番号に依存せず、判断が変わるときに更新する。原文にない過去の議論や、採用されなかった案を推測で補わない。

## 設計判断

### D1: GIFは動きを保って圧縮する

**課題**：フレームを減らすとアニメーションの意味や滑らかさが変わる。過大な入力はデコードだけで端末メモリを圧迫する。

**採用判断**：色数と寸法を段階調整し、2MB以下に達したら追加試行を止める。過大な入力は先に止める。

**理由と制約**：最高画質を延々と探索するより待ち時間を優先する。二値透過を保ち、失敗しそうな設定は直前出力から飛ばす。

### D2: 動画の準備は添付時に始める

**課題**：投稿ボタンを押してから変換すると長時間の待ちが集中し、変換前には保存用blobも存在しない。

**採用判断**：添付時に送信・変換を行い、readyになるまで投稿を止める。送信は実バイト%、変換以降は段階で示す。

**理由と制約**：サービスの変換progressは全体進捗ではない。409の既存jobを扱う一方、PDSから消えたblobを再利用できるとはみなさない。

送る前の確認では、ブラウザの `<video>` にメタデータだけ読ませて長さと縦横を取る。読み込めない理由（デコード・時間切れ・映像なし・長さなし）は文言で分けて出す。iPhoneのSafariはAVFoundationで読み、ほかの環境で同じ動画を読めても実機で読めるとは限らない。利用者はconsoleを見られないので、報告から原因を切り分けられるよう画面に理由を出す（issue #519、change [name-video-read-failures](../../changes/name-video-read-failures/design.md)）。MediaErrorの `message` はブラウザごとに違うので、画面にはコードだけ出す。

### D3: HLSはMSE対応を優先する

**課題**：ChromeはHLS対応をmaybeと返してもCDNへのリダイレクトで組み込み再生に失敗した実測がある。

**採用判断**：MSEがあればhls.js、無い環境だけ組み込み再生にする。新規再生時は前の動画を止める。

**理由と制約**：canPlayTypeだけで再生経路を決めない。外部サービスの実測上の制約は原文資料へ残し、将来変更する際は対象ブラウザで確認する。

### D4: リンク情報の取得失敗で執筆を止めない

**課題**：外部サイトやメタデータ補助サービスは常に応答するとは限らない。

**採用判断**：取得とフォールバックが失敗してもホスト名を残し、投稿を続けられるようにする。

**理由と制約**：リンクはhttp(s)だけを操作可能にし、記事本文の配置と一覧を二重表示しない。解放するObject URLは自分が作ったものに限る。

Nagiの投稿OGPは最大2 MBの添付を配信できる。AppViewのリンクカード画像取得と保存するサムネイルの上限は1 MBなので、編集欄ではAppViewから取得できなかったNagi投稿のOGPだけを同一オリジンで取得し、既存の画像処理で1 MB以内にする。カードの投稿とOGPの参照先を照合し、公開可否はOGP配信時の判定に従う。

### D5: 一覧の画像はBlueskyのCDNの縮小版で読む

**課題**：AppViewの `/api/blob` はblobを原寸で中継するだけで、縮小版を返さない。ブログ一覧（2カラム）やフィードのアバターが原寸画像を件数分読み、表示が遅く、自宅サーバーのAppViewにも負荷がかかっていた（#345）。

**採用判断**：AppViewには縮小版の生成・キャッシュを持たせず、`/api/blob/<did>/<cid>` からDIDとCIDを取り出して、Blueskyの画像CDN（`cdn.bsky.app/img/<preset>/plain/<did>/<cid>@webp`）の縮小版を読む（オーナーの決定）。取得できない画像だけ元のURLへ切り替える（オーナーの決定）。対象は `BlogCard` のカバー（`feed_thumbnail`）と `Avatar` 部品（通常・小は `avatar_thumbnail`、大は `avatar`）とし、Bluesky APIが返す `avatar` プリセットのアバターも通常・小では `avatar_thumbnail` に置き換える。カバーは幅数百pxのカードなので長辺1000pxで足り、CDNに横長の小さいプリセットが無いため `srcset` は付けない。プロフィール見出しの76pxは高密度画面で128pxだと粗いので、大サイズだけ `avatar` にする。

**理由と制約**：CDNはDIDからPDSを引いてblobを取るので、Nagi PDS（`pds.nagi.nexus`）を含むどのPDSのblobにも使える。2026-12-09に、本番のブログ一覧の全カバーと著者アバター、Nagi PDS上の記事カバー・投稿画像・アバターがCDNから取れることを確かめた（画像でないblobだけ502）。縮小版は、JPEGより転送量が小さいWebPで受け取る（JPEGと違い透過は残る）。JPEGの縮小版ではアニメーションGIFが止まることを前提に対象を決めた（WebPでの動きは未確認）。表示側の画像情報に形式が無いため、GIFを添付できる投稿の画像（フィードの画像タイル、プロフィールのメディア一覧、フィードに出す記事のヘッダー）は対象にしない。リンクカードは記事本文と部品を共有するので対象にしない。記事ページの本文・カバー、拡大表示、編集、クロスポスト、カード画像のcanvas描画は原寸のURLを使う（canvasは `/api/blob` のCORSを前提にしている）。

失敗の検知は `onerror` 属性ではなくattachment（`{@attach}`）で行う。`onerror` 属性や `use:` を付けた `<img>` は、SSRが `onerror="this.__e=event"` のインラインハンドラを出力し、本番のCSP（`script-src` はハッシュのみ）で止められるため、hydration前の失敗を拾えない。attachmentはhydration後にlistenerを付け、それまでに失敗していた画像（`complete` かつ `naturalWidth` が0）もその場で切り替える。閲覧者のブラウザが `cdn.bsky.app` に接続するので、Bluesky側にアクセス元が伝わる（BlueskyのアバターやBlueskyの投稿の閲覧では従来も同じCDNを使っていた）。CSPの `img-src` は本番でも `https:` を許可しているので変更していない。

## 実装の入口

現在のコードを調べるための入口。行番号は管理せず、ファイル内の処理名・責務で探す。ファイル移動時はこの一覧を更新する。

| ファイル                                                                                      | 探す処理・責務           |
| --------------------------------------------------------------------------------------------- | ------------------------ |
| [src/lib/images.ts](../../../src/lib/images.ts)                                               | 画像処理と上限           |
| [src/lib/gif-compression-core.ts](../../../src/lib/gif-compression-core.ts)                   | GIF圧縮方針              |
| [src/lib/video.ts](../../../src/lib/video.ts)                                                 | 動画サービスの送信・変換 |
| [src/lib/components/VideoPlayer.svelte](../../../src/lib/components/VideoPlayer.svelte)       | 再生経路                 |
| [src/lib/components/LinkCardEditor.svelte](../../../src/lib/components/LinkCardEditor.svelte) | リンクカード編集         |
| [src/lib/media/thumbnail.ts](../../../src/lib/media/thumbnail.ts)                             | 縮小版のURLと失敗の検知  |
| [src/lib/components/Avatar.svelte](../../../src/lib/components/Avatar.svelte)                 | アバターの縮小版表示     |
| [src/lib/components/BlogCard.svelte](../../../src/lib/components/BlogCard.svelte)             | ブログカードのカバー     |

## 出典と変更時の扱い

- [導入時コメント原文](../../reference/comment-snapshot/media-processing.md)は、基準コミット `24aad5eebea23501b9f7f0b9dfcbde2aa6f6bfdf` の固定資料である。原文内の行番号はそのコミットだけを指す。
- [機械可読台帳](../../comment-catalog.json)に元ファイル・行範囲・原文・SHA-256を保持する。コメント削減後も履歴として残し、現在のコードに合わせて書き換えない。
- [既知の不整合](../../known-gaps.md)に現在の要件と旧説明の違いを記録する。改善が実装済みとは扱わない。
- 振る舞いの変更はspec.md、判断の変更はこの文書へ反映する。原文資料は増補・修正する現行設計書として使わない。
