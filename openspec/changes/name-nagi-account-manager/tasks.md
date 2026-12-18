# Tasks

## 1. 画面

- [x] 1.1 `pds-ui/overlay/public/oauth-client-metadata.json` を加え、`client_name` だけを「Nagi」にする。
- [x] 1.2 `build.sh` で、`client_name` 以外が上流と同じかを確かめる。
- [x] 1.3 名前とホスト名の置き換え先を確かめるテストを加える。
- [x] 1.4 組み立てた結果の `oauth-client-metadata.json` が「Nagi」になっていることを確かめる。
- [x] 1.5 直接開いたときのログイン画面を偽の応答で開き、PCとスマホの幅、ライトとダークで確かめる。

## 2. 文書

- [x] 2.1 主仕様・設計・既知の不整合・`pds-ui/README.md` を更新する。

## 3. この変更に含めないこと

- 本番のサーバーへの反映と、本番での確認。
- Nagiアプリのクライアント名、パスキーの作成画面に出るサービス名、メールの差出人の名前。
