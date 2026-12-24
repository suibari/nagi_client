# Tasks

## 1. 仕様

- [x] 1.1 MEDIA-03 から送る前の読み込みを MEDIA-08 に分け、要素が答えないときのボックスによる代わりの確認と、待ち時間（5秒・15秒）を足す。

## 2. 実装

- [x] 2.1 `readVideoMetadata` で、要素を見えない形で文書に付け、`playsinline` と明示的な `load()` を使い、`loadedmetadata` 以外のイベントでも受け取る。
- [x] 2.2 MP4・MOVのボックスから長さと縦横を読む `readContainerMetadata` を足し、5秒・15秒の待ち時間で使い分ける。

## 3. 検証と同期

- [x] 3.1 合成したボックス（`moov` 末尾・先頭、64ビットの大きさ、回転、映像トラックなし、縦横0、長さ0、長さ上限超過、偽の短い `mvhd`、fragmented、壊れたボックス、WebM、読み出しの失敗）と、要素が答えない・遅れる・デコードできないときの待ち時間の単体テストを足す。
- [x] 3.2 ffmpegで作ったHEVC（moov末尾のtrim、faststartのtrim、回転、fragmented、音声のみ）で、ボックスの値がffprobeと、PlaywrightのWebKit・Chromiumで要素の値と一致することを確かめる。
- [x] 3.3 主仕様・design.md・known-gaps.md を実装と一致させる。
- [ ] 3.4 本番に入ったら、報告者にカット編集した動画で再試行してもらう（known-gaps の確認境界）。
