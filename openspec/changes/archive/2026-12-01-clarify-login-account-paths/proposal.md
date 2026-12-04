# Proposal

## Why

`/login` はハンドル入力から始まり、アカウントを持たない利用者は、登録ボタンを押す前にどのサービスでアカウントを作るか分からない。2026年12月1日の集計では、参加CTAの表示27件、クリック5件、登録OAuth開始1件が報告されている。 [Issue #272](https://github.com/suibari/nagi_client/issues/272)

## What Changes

- `/login` に既存アカウントでログインする節と、アカウントを持っていない方の節を表示する。既存アカウントの節では、手持ちのBlueskyアカウントを使え、新たな登録が不要であることを案内する。
- 初期表示の新規作成欄には「アカウント作成」ボタンを置く。押すと同じ欄が登録先の選択に切り替わり、「戻る」で初期表示に戻る。
- 登録先の選択では、Nagiで使うアカウントと公開投稿などのデータを保管する場所を選ぶことを日英で説明する。Blueskyを選ぶとBlueskyの認証画面へ進み、登録と認可が終わるとNagiに戻ることを伝える。
- 初回の登録先はBluesky。将来Nagi PDSでの登録が利用可能になったときは、同じ選択欄に追加できる構成にする。
- 「アカウント作成」と登録先の選択を個別に計測し、登録先の選択から既存の認証受付・OAuthの計測につなげる。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session` の [AUTH-07](../../../specs/auth-session/spec.md#auth-07) に、登録先を選ぶ段階と、選択後に認可を開始する条件を追加する。
- `seo-deployment` の [SEO-08](../../../specs/seo-deployment/spec.md#seo-08) と [SEO-10](../../../specs/seo-deployment/spec.md#seo-10) に、登録先を開くクリックと登録先の選択の計測を追加する。

## Impact

- 変更対象はログイン画面、日英の翻訳辞書、Umamiの登録計測とプライバシーポリシー。`AUTH-01`、`AUTH-03`、`AUTH-05` が定める認可処理は既存の経路を使う。
