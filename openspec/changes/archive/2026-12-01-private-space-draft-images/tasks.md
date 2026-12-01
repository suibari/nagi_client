# Tasks

## 1. 仕様

- [x] 1.1 差分仕様を `openspec validate private-space-draft-images --strict` で検証する。

## 2. AppView（別リポジトリ）

- [x] 2.1 下書きのレコードに画像とサムネイルを足す。lexicon の再公開はマージ時に deploy.sh が行う（goat 0.2.10）。
- [x] 2.2 space の下書きの画像・サムネイルの参照を検証して取り込み、返す。

## 3. クライアント

- [x] 3.1 下書きに画像とリンクカードのサムネイルを保存・復元する。上げていない CID だけを上げ、復元は本人の OAuth で `com.atproto.space.getBlob` を呼ぶ（POST-13）。下書き一覧の注記を保存先に合わせる。
- [x] 3.2 「移すとできること」に下書きの画像の項目を足す（PREF-08）。

## 4. 仕上げ

- [x] 4.1 ローカルの PDS・AppView・クライアントで、画像付きの下書きの保存と復元を通して確かめる。
- [x] 4.2 主仕様に反映（archive）し、型検査・単体テスト・OpenSpec 検証を通す。
