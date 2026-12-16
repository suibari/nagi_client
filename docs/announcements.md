# お知らせの出し方

お知らせは `src/lib/announcements/announcements.json` に書き、アプリに同梱する。管理画面は無い。公開・期限の変更・取り下げは、どれもこのファイルを直してデプロイする。振る舞いの要件は OpenSpec の UI-19〜21・NOTIFY-13。

## 書き方

| 項目          | 内容                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| `id`          | 英小文字・数字・ハイフンで64文字まで。`2026-12-announcements` のように年月で始める。公開後は変えない |
| `importance`  | `normal` か `important`                                                                              |
| `publishedAt` | 公開日時。これより前は出ない                                                                         |
| `expiresAt`   | 期限。過ぎると画面から消え、設定の一覧には残る。通常は公開から2週間を目安にする                      |
| `withdrawn`   | `true` にすると取り下げ。設定の一覧からも消える                                                      |
| `title`       | `ja` と `en`。日本語は40文字まで                                                                     |
| `body`        | `ja` と `en`。日本語は200文字まで。改行は `\n`                                                       |
| `links`       | `label`（`ja`・`en`）と `href`（`/` で始まるNagi内のパスか `https://`）                              |
| `subject`     | リアクションの対象。手で書かず、下のスクリプトで入れる                                               |

- 重要は、利用者に操作や確認が必要なものに限る（仕様の変更で設定のし直しが要る、長い停止がある、など）。重要はゲストにも出て、Pushも送れる。機能の追加は通常にする。
- 文章は敬語（です・ます調）で、名義を付けない。botたんの口調にしない。登録を勧める文にしない。
- 英文は、日本語から自動翻訳したものを入れる。画面には「自動翻訳」と原文の開閉が出る。
- 詳しい説明が要るときは、ブログの記事へ `links` でつなぐ。

形は `src/lib/announcements/announcements.test.ts` が確かめる。

## 手順

1. `announcements.json` の先頭に書き足す。
2. リアクションを付けられるようにするには、運営者がレコードを置く。置くまでリアクションの欄は出ない。
   ```sh
   node scripts/announcement-record.mjs <id>          # 中身の確認だけ
   NAGI_OPERATOR_HANDLE=... NAGI_OPERATOR_APP_PASSWORD=... \
     node scripts/announcement-record.mjs <id> --write
   ```
   運営者のPDSに `com.suibari.nagi.announcement` が1件でき、`subject` がファイルに書かれる。そのままコミットする。
3. `npm test` を通し、PRにする。
4. 重要なお知らせをPushするときは、デプロイを確かめてから、AppViewのリポジトリの `docs/announcements.md` の手順で1回だけ送る。
