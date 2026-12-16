# お知らせの出し方

お知らせは `src/lib/announcements/announcements.json` に書き、アプリに同梱する。管理画面は無い。公開・期限の変更・取り下げは、どれもこのファイルを直してデプロイする。振る舞いの要件は OpenSpec の UI-19〜22・NOTIFY-13。

## 承認

**オーナーが文面を読んで明示的に承認したものだけを、専用のPRで同梱する。** 機能の追加や規約の修正に合わせて、実装者の判断で足さない。何が承認に当たらないかは `AGENTS.md` にある。

1. 実装者が、お知らせの全文（日英の文面、リンク、重要度、公開日時、期限）をチャットで示す。
2. オーナーが読んで、そのお知らせにOKと答える。直したときは、直した全文にもう一度OKをもらう。
3. 実装者が、お知らせだけのブランチを切り、`announcements.json` に文面を、`approvals.json` に記録を足す。
   ```json
   {
   	"id": "2026-12-feedback",
   	"approvedAt": "2026-12-16",
   	"basis": "何をもってOKとされたか",
   	"content": "sha256:…"
   }
   ```
   `content` は中身すべてのハッシュで、`node scripts/announcement-approval.mjs` が示す。記録するのは、OKをもらった文面と同じことを確かめた後にする。
4. この2ファイルだけのPRを作り、本文に全文を載せる。
5. オーナーが読んでマージする。マージしたものだけが配信される。

文面・英文・リンク・重要度・日時・取り下げのどれを変えるときも、同じ手順を踏む。記録と中身が一字でも違うとテストとビルドが失敗し、ほかのファイルの変更が混ざるとPRの確認が失敗する。

## 書き方

| 項目          | 内容                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `id`          | 英小文字・数字・ハイフンで64文字まで。`2026-12-feedback` のように年月で始める。公開後は変えない |
| `importance`  | `normal` か `important`                                                                         |
| `publishedAt` | 公開日時。これより前は出ない                                                                    |
| `expiresAt`   | 期限。過ぎると画面から消え、設定の一覧には残る。通常は公開から2週間を目安にする                 |
| `withdrawn`   | `true` にすると取り下げ。設定の一覧からも消える                                                 |
| `title`       | `ja` と `en`。日本語は40文字まで                                                                |
| `body`        | `ja` と `en`。日本語は300文字まで。改行は `\n`                                                  |
| `links`       | `label`（`ja`・`en`）と `href`（`/` で始まるNagi内のパスか `https://`）                         |
| `subject`     | リアクションの対象。手で書かず、下のスクリプトで入れる                                          |

- すべてのアップデートをお知らせにしない。対象は、利用者から見てふるまいが変わるものだけ。次のものは書かない。
  - バックエンドだけの変更
  - クライアントの変更でも、見た目やふるまいが大きく変わらないもの
- 重要度は次で選ぶ。重要はゲストにも出て、Pushも送れる。通常はどちらもしない。
  - 重要：メンテナンス、障害、規約のうち権利・義務・料金・データの扱いに関わる変更
  - 通常：新機能の紹介、改善の報告、意見の募集、規約の軽微な変更（誤字の修正や表現の整理など、利用者に不利益がないもの）
  - 規約の変更に両方が含まれるときは、重要にする
- 同時に出るのは、PCでもスマホでも1件まで。重要が先、同じ重要度では新しい順で、閉じるたびに次が出る。古いものが溜まらないように期限を切る。
- 公開も期限の変更もデプロイが要るので、障害の発生をすぐ知らせる用途には向かない。
- 文章は敬語（です・ます調）で、名義を付けない。botたんの口調にしない。登録を勧める文にしない。
- 英文は、日本語から自動翻訳したものを入れる。画面には「自動翻訳」と原文の開閉が出る。
- 詳しい説明が要るときは、ブログの記事へ `links` でつなぐ。

形は `src/lib/announcements/announcements.test.ts` が確かめる。

## 手順

1. 上の承認を受け、`announcements.json` の先頭と `approvals.json` に書き足す。
2. `node scripts/announcement-record.mjs` を走らせ、リアクション対象の参照（`subject`）を書き足す。通信はしない。`id` と `publishedAt` から決まるので、どちらかを変えたら走らせ直す。レコードを置いた後は、どちらも変えない。
3. `npm test` を通し、お知らせだけのPRにする。
4. オーナーがマージすると、GitHub Actionsの「お知らせのレコード」が、運営者（suibari.com）のPDSに `com.suibari.nagi.announcement` を置く。失敗したら、原因を直してからActionsの画面で走らせ直す。あるレコードには触れないので、何度走らせてもよい。
5. 重要なお知らせをPushするときは、オーナーが、デプロイを確かめてから、AppViewのリポジトリの `docs/announcements.md` の手順で1回だけ送る。

### 最初に1回だけの準備

オーナーが、suibari.comのアプリパスワードを作り、`main` からしか使えない環境に入れる。値はコマンドの後に聞かれるので、コマンドやチャットには書かない。

```sh
R=repos/suibari/nagi_client/environments/announcement-record
gh api -X PUT $R -F 'deployment_branch_policy[protected_branches]=false' \
  -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST $R/deployment-branch-policies -f name=main
gh secret set NAGI_OPERATOR_APP_PASSWORD --env announcement-record --repo suibari/nagi_client
```
