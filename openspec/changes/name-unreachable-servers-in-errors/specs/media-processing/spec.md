# Spec Delta

## MODIFIED Requirements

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
