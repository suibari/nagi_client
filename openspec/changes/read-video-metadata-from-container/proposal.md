# Proposal

## Why

issue #519 の続き。change [name-video-read-failures](../name-video-read-failures/proposal.md) で読み込めない理由を文言に出したところ、報告者の再試行（2026-12-24）で出たのは「この動画を読み込めませんでした。読み込みが15秒以内に終わりませんでした」だった。デコードの失敗（`onerror`）ではなく、ブラウザの `<video>` が15秒以内に `loadedmetadata` を返していない。未編集の画面収録は送れ、iPhoneでカット編集したものだけが落ちる。編集前後ともHEVC。実ファイルとiPhone実機での確認は、まだ無い。

長さと縦横は、送る前の10分の確認と、投稿に保存する縦横比のために必要である。ブラウザがそれを返さないだけで、動画サービスが変換できる動画まで止めている可能性がある。

## What Changes

- 動画の読み込みを始める形を変える。`<video>` を見えない形で文書に付け、`playsinline` を付け、明示的に `load()` する。`loadedmetadata` のほか、`durationchange`・`loadeddata`・`canplay`・`resize` でも、長さと縦横がそろえば受け取る。
- 並行して、MP4・MOVのボックス（`moov` の `mvhd`・`tkhd`・`hdlr`）を直接読み、長さと縦横を取る。ファイル全体は読まない。
- `<video>` が5秒以内に答えず、ボックスから長さと縦横を読めたら、その値で確認して送信へ進む。ボックスから映像トラックが無い・長さが無いと分かったら、その理由で止める。
- ボックスも読めない（WebM・MPEG、壊れたファイル、長さの無いfragmented MP4、読み出しの失敗）ときは、従来どおり15秒で「読み込みが15秒以内に終わりませんでした」を出す。
- `<video>` がデコードできないと答えた（`onerror`）ときは、ボックスを読めても従来どおり止める。
- 形式・300MB・10分の基準は変えない。ボックスから読んだ長さにも10分の上限をかける。文言は変えない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `media-processing` — MEDIA-03 から、送る前の動画の読み込み（読めない理由の伝え方を含む）を新しい MEDIA-08 に分け、ボックスによる代わりの確認と待ち時間を足す。

## Impact

- `src/lib/video.ts`（`readVideoMetadata`）、`src/lib/video-container.ts`（新規、ボックスの読み取り）。
- 保存するデータの形（`aspectRatio`）・外部サービスへの書き込み・文言は変えない。
- ボックスで通した動画は、ブラウザでデコードできるかを確かめていない。動画サービスが変換できなければ、送信後に従来の「動画を変換できませんでした。別の動画でお試しください」になる。
