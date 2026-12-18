# Nagiのサーバーの登録画面

Nagiのサーバー（Tranquil PDS）が配る画面とメールの文面を、Nagi用に差し替えるためのもの。サーバー本体は変えない。仕様は [AUTH-14](../openspec/specs/auth-session/spec.md#auth-14) と [AUTH-15](../openspec/specs/auth-session/spec.md#auth-15)、理由は [D11とD12](../openspec/specs/auth-session/design.md) にある。

## ライセンス

このフォルダは [Tranquil PDS](https://tangled.org/tranquil.farm/tranquil-pds) の画面をもとにしており、**AGPL-3.0-or-later** に従う（[LICENSE](LICENSE)）。リポジトリのほかの部分はMITのままで、このフォルダのコードを `src/` へ写してはならない。

## 中身

| 場所                   | 内容                                                             |
| ---------------------- | ---------------------------------------------------------------- |
| `overlay/`             | 加えるファイル。登録画面、許可の要約、配色、日英の文言、テスト   |
| `patches/`             | 上流のファイルへの差分。言語、許可画面、ログイン画面の例など     |
| `mail-templates/`      | 日英併記のメール。新しいアカウントの既定が英語なので `en` に置く |
| `external-services.md` | Googleなど、外部サービスでの登録を有効にする手順                 |
| `build.sh`             | 固定した版を取得し、差分を重ね、テストしてから組み立てる         |

## 組み立てる

Node.jsとpnpmが必要。

```sh
pds-ui/build.sh /tmp/nagi-pds-ui
```

差分が当たらないとき、取得したコミットが違うとき、テストが失敗したときは止まる。

## 反映する

1. サーバーを、`build.sh` の `TAG` と同じ版にする。画面と本体の版がずれると、登録できなくなることがある。
2. いまの画面のフォルダを控える（`FRONTEND_DIR`。既定は `/var/lib/tranquil-pds/frontend`）。
3. 組み立てた中身を、そのフォルダとして読み取り専用でマウントする。
4. メールの文面を `mail-templates` ごとマウントし、次を設定する。

   ```sh
   COMMS_TEMPLATES_DIR=/templates
   COMMS_TEMPLATE_LOCALES=en
   ```

   文面が足りないと、サーバーは起動しない。

5. 管理画面でサーバーの名前を「Nagi」にする。上流のアカウント管理画面の見出しに出る。ブラウザのタブの名前とアイコンは、この設定によらず「Nagi」になる。
6. 再起動し、登録画面を開いて確かめる。

戻すときは、マウントと2つの設定を外して再起動する。画面のフォルダにデータは入らないので、アカウントには影響しない。

`homepage.html` は外してある。`https://pds.nagi.nexus/` を開くと、上流の紹介ページの代わりにログイン画面が出る。

## 公開までの順序

招待制を外すと、**Nagiのログイン画面に「Nagi（おすすめ）」が自動で出る**。必ず最後に行う。

1. 本番を固定した版へ上げる。
2. 画面、メールの文面、サーバーの名前を反映する。
3. メールの送信を設定し、実際に届くことを確かめる。
4. 招待コードを使い、iPhone・Android・PCのパスキーとパスワードで登録を確かめる。
5. [外部サービス](external-services.md)に登録して設定し、サービスごとに登録とログインを確かめる。
6. 承認済みの利用規約とプライバシーポリシーを公開する。
7. `INVITE_CODE_REQUIRED=false` にする。
8. Nagiのログイン画面から登録できることを確かめる。

止めたいときは `INVITE_CODE_REQUIRED=true` に戻す。次にログイン画面を開いた人から、選択肢が消える。

## 上流の版を上げる

1. `build.sh` の `TAG` と `COMMIT` を変えて実行する。
2. 差分が当たらなければ、上流の変更を読んで `patches/0001-nagi.patch` を作り直す。
3. `oauth-client-metadata.json` の `client_name` 以外が上流と違うと言われて止まったら、上流のファイルを写し、`client_name` だけを「Nagi」にして `overlay/public/` に置き直す。
4. 新しい版を使い捨ての環境で動かし、登録から戻るまで、外部サービス、許可の画面、メールを確かめる。**台帳（`PLC_DIRECTORY_URL`）とリレー（`CRAWLERS`）は必ずモックに向ける。** 既定のままだと、試したアカウントが公開の台帳に残る。
5. リスト投稿の許可（`space:`）に対応したら、`isListPostScope` と許可の画面の一言を外す。
