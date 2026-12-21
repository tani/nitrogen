# Nitrogen Browser の開発ガイド

このリポジトリ全体に適用する。利用方法は [README.md](README.md)、機能の配置と権限境界は [ARCHITECTURE.md](ARCHITECTURE.md) を参照する。

## 着手時

- Bun 1.5.0 を使う。初回はルートで `bun install --frozen-lockfile`。以降のコマンドもルートで実行する。
- Bun workspaces と `Bun.build` を使う。ビルド対象は [tools/build.ts](tools/build.ts) に集約する。`dist/`、`apps/ui/dist/`、`release/` を直接編集しない。
- TypeScript、ES Modules、React、CSS Modules を使う。既存の `packages/` に同じ責務があればそこを拡張する。依存を追加するときは利用するワークスペースに宣言し、`bun.lock` は Bun で更新する。
- UI 文言は日本語。macOS の操作は [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines) に合わせ、キーボード操作、アクセシブルな名前、ライト・ダーク両方の表示を維持する。

## 機能を追加・変更するとき

1. 必要な権限を先に決める。見た目だけなら CSS、サイト固有の自動化ならユーザースクリプトを優先する。ページの加工だけのためにメインプロセスの権限を与えない。
2. 同梱機能の ID と依存条件は [拡張カタログ](packages/shared/extensions.ts) に置く。組み込み機能は [メイン側](apps/desktop/builtins.ts) と [UI 側](apps/ui/builtins.tsx) で必要な処理だけ登録する。無効化時はボタンだけでなく、メニュー、IPC、監視、起動時の処理も止める。保存データは消さない。
3. IPC の型は [共有モデル](packages/shared/model.ts) に置く。React から Node.js やメインプロセス用モジュールを直接呼ばない。`window.host` はシェル専用。送信元フレーム、対象タブの所有権、実行時の入力をメイン側で検証する。
4. タブのコンテナは作成後に変更しない。再利用、別窓移動、休止復帰でもセッションを維持する。一時タブを保存したり、外部拡張やユーザースクリプトを一時セッションへ読み込んだりしない。
5. 利用者の操作や起動オプションを変えたら README、権限やプロセスの境界を変えたら設計書も更新する。

## 検証

変更範囲に応じて選ぶ。実行したコマンドと結果、未検証の環境を報告する。

| 変更対象             | コマンド                                                                              |
| -------------------- | ------------------------------------------------------------------------------------- |
| 書式・静的解析       | `bun run format:check`、`bun run lint`                                                |
| 型・ビルド           | `bun run build`                                                                       |
| 個別パッケージ       | 例：`bun run --filter @nitrogen-browser/tabs test`。全ワークスペースは `bun run unit` |
| タブ・拡張・権限境界 | `bun run test:scenarios`（ビルド後に `bun test` から Electron を起動）                |
| シェルと各機能の統合 | `bun run start --smoke`                                                               |
| 全体                 | `bun run test`（単体、シナリオ、スモークの順）                                        |

- シナリオは [containers.test.ts](apps/desktop/containers.test.ts) の一時プロファイルとローカル HTTP サーバーを使う。実アカウント、秘密鍵、通常の閲覧データを使わない。`--disable-nitrogen-browser-extensions` はプロファイルを分離しない。
- 表示だけでなく実際の URL、通信先に届く Cookie、履歴などを確認する。休止テストは Playwright の接続がキャプチャ判定に影響するため [sleep.mjs](apps/desktop/sleep.mjs) から直接 Electron を操作する。テストのために休止の除外条件を緩めない。
- UI を変えたら実際の Electron で操作する。拡張機能は既定・個別無効・全無効のうち変更に関係する構成を確認する。全無効でも URL 入力と基本的な閲覧ができること。
