# Tasks

## 1. 仕様

- [x] 1.1 MEDIA-03 に、読み込めない動画の理由を文言で伝える要件とシナリオを足す。

## 2. 実装

- [x] 2.1 `readVideoMetadata`・`checkVideoMetadata` の失敗に理由（とMediaErrorのコード）を持たせる。
- [x] 2.2 添付欄で理由ごとの文言を出す（日本語・英語）。

## 3. 検証と同期

- [x] 3.1 4つの理由とMediaErrorのコードの単体テスト、文言の描画のテストと、壊れた動画を読ませるChromiumのE2Eを足し、単体テストと型チェックを通す。
- [x] 3.2 カット編集に近い形のHEVCをffmpegで作り、WebKit（GStreamer版）で読めることを確かめる（再現はしなかった）。
- [x] 3.3 主仕様・design.md・known-gaps.md を実装と一致させる。
