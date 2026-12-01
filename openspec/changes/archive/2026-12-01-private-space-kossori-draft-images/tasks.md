# Tasks

## 1. 仕様

- [x] 1.1 差分仕様を `openspec validate private-space-kossori-draft-images --strict` で検証する。

## 2. AppView（別リポジトリ）

- [x] 2.1 space type の宣言に `com.suibari.nagi.post` を足し、下書きのレコードに画像とサムネイルを足す。lexicon の再公開はマージ時に deploy.sh が行う（goat 0.2.10）。
- [x] 2.2 取り込みで、space のこっそり投稿（添付なし）を `applyMutation` で作成・更新・削除する（他人の行と同じ URI は飛ばす、返信先がこっそりのスレッドかを確かめる、botたんの返信ジョブを積む）。
- [x] 2.3 space 由来のこっそり投稿は AppView の削除 API で消せないようにし（クライアントは space から消す）、画像付きの下書きを取り込んで返す。

## 3. クライアント

- [x] 3.1 保存先が自分の PDS のこっそり投稿を space へ書き、AppView に取り込ませる。削除も space から。権限が無ければ送らずに再認可を案内する（POST-13）。
- [x] 3.2 下書きに画像とリンクカードのサムネイルを保存・復元する。上げていない CID だけを上げ、復元は本人の OAuth で `com.atproto.space.getBlob` を呼ぶ（POST-14）。下書き一覧の注記を保存先に合わせる。
- [x] 3.3 「移すとできること」に下書きの画像の項目を足す（PREF-08）。

## 4. 仕上げ

- [x] 4.1 ローカルの PDS・AppView・クライアントで、こっそり投稿・画像付きの下書きの保存と復元を通して確かめる。
- [x] 4.2 主仕様に反映（archive）し、型検査・単体テスト・OpenSpec 検証を通す。
