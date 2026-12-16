# Sumi 0.10 — Electron browser prototype

Linux x86_64 同梱版は展開後に ./sumi を起動。一般的なデスクトップ環境（GTK、NSS、音声ライブラリ、Chromium sandbox 対応）が必要です。root で実行しないでください。

## ページ翻訳（Built with PLaMo）

Web ページのアドレスバー右側で翻訳アイコンを押すと、表示中の本文を日本語に順次置き換えます。同じボタンで処理中は中止、完了後は原文に復元できます。サイトが書き換えた箇所は上書きしません。ページ自身のスクリプトからは訳文も見えます。

[PFN の PLaMo 3 Translate 0.8B](https://huggingface.co/pfnet/plamo-3-translate-0.8b) の [TeamFlaxia による非公式 ONNX 変換](https://huggingface.co/TeamFlaxia/plamo-3-translate-0.8b-onnx) を利用します。初回に [PLaMo Community License](https://plamo.preferredai.jp/info/plamo-community-license-ja) を確認して同意すると、Hugging Face から約 1.05 GB をダウンロードします。モデル本体は配布物に含みません。既定の保存先は Electron の userData 内の plamo-3-0.8b-q4 です。オフライン用には SUMI_PLAMO_DIR に絶対パスを指定し、固定リビジョン 1c8417ee1a72442440ad515b02f99186c81fd08a の tokenizer.json、tokenizer_config.json、onnx/model_q4.onnx をその直下に並べてください。検証に失敗したファイルは削除して再取得してください。

翻訳モジュールは packages/translate にあります。ページから本文を抽出する処理を隔離ワールドで行い、Electron utilityProcess の onnxruntime-node（CPU、最大4スレッド）で PFML3 プロンプトを使い、KV キャッシュ付きの貪欲復号を行います。翻訳プロセスは一度に1ページを処理し、完了から60秒後に終了します。モデル取得時も翻訳用テキストをサーバーに送信しません。

対象は実行時のメインフレームにある可視テキストノードです。編集欄、コード、数式、翻訳禁止指定、画像、フレーム内部、後から追加された内容は対象外です。インライン装飾の境界で文が分かれる場合があります。1回あたり最大600種類、合計6万 UTF-16 コード単位、単一ノードは1万2千までで、超過部分や生成上限に達した部分は原文が残ります。日本語が主体のページには不要な訳が入る場合があります。

実モデル統合テストは SUMI_PLAMO_DIR に取得済みのディレクトリを指定し、SUMI_TEST_TRANSLATE=1 を付けて npm test を実行してください。

## メモリと配布

「タブ」の葉ボタンで現在のウィンドウのバックグラウンドタブを手動休止できます。表示中・常駐・保護・復元対象・読み込み中・音声再生中・画面キャプチャ中のタブと、入力や再生を検知したタブは除外します。休止するとレンダラーを解放し、タブを再選択したときに履歴から再読み込みします。フォーム、通話、通知や動的な状態の完全な保持は保証されません。作業中のページは先に保護してください。自動休止は既定でオンです。非表示になってから30分後に毎分のチェックで休止します。タブを右クリックして自動休止をオフにすると手動休止からも除外され、休止中なら復帰します。復元対象では設定を保存します。

Linux 配布版の Electron ロケールは ja、en-US、en-GB です。Linux で npm run linux の後、tar -C release -cJf Sumi-linux-x64.tar.xz Sumi-linux で圧縮できます。

### Electron 設定の参考資料

- [VS Code の Chromium 設定](https://github.com/microsoft/vscode/blob/main/src/mainImpl.ts) を参考に、ネットワーク転送バッファの上限パラメーターと画面変更時の描画メモリ再計算を指定しました。
- [ウィンドウ設定](https://github.com/microsoft/vscode/blob/main/src/vs/platform/windows/electron-main/windows.ts) と [コードキャッシュ](https://github.com/microsoft/vscode/blob/main/src/vs/platform/windows/electron-main/windowImpl.ts) を参考に、内蔵 UI だけスペルチェックを無効化し、V8 の bypassHeatCheck を指定しました。キャッシュはディスクを使います。閲覧ページには適用しません。
- [配布処理](https://github.com/microsoft/vscode/blob/main/build/gulpfile.vscode.ts) を参考に、開発用依存関係と不要なソースマップを除外しています。

## 開発

Node.js 24 と npm 11.19 以降を使います。ルートで npm ci、続いて npm start。初回は Electron と依存ライブラリをダウンロードします。vite-plus はローカル依存です。グローバルインストールは不要です。

翻訳には同梱の CPU 版 ONNX Runtime を使います。古い npm で Linux x86_64 にインストールする場合は、不要な CUDA ライブラリの取得を避けるため `ONNXRUNTIME_NODE_INSTALL=skip npm ci` を使ってください。

npm workspaces で次の単位に分割しています。アプリ、テスト、配布ツールは TypeScript と ES Modules、画面は TSX / CSS Modules で記述します。画面からは preload の型付き IPC を通して操作します。React からメインプロセス用の index.ts を直接 import しないでください。

| 場所               | 担当                                           |
| ------------------ | ---------------------------------------------- |
| apps/desktop       | Electron ウィンドウ、IPC、状態保存、統合テスト |
| apps/ui            | React シェル、アドレスバー、機能画面の組み立て |
| packages/tabs      | コンテナ分離、ドメイン別スタック、表示領域     |
| packages/ads       | フィルター取得とリクエスト遮断                 |
| packages/bookmarks | ブックマーク操作と一覧                         |
| packages/scripts   | URL 照合、注入と管理画面                       |
| packages/rss       | フィード取得と記事一覧                         |
| packages/nostr     | 鍵、署名、同期と設定画面                       |
| packages/shared    | URL 検証と IPC 型定義                          |

- `npm run lint` で静的解析、`npm run format` で一括整形、`npm run format:check` で変更せず整形状態を確認
- npm run build で全体の型検査後、Vite+ で UI、Electron 本体、翻訳ワーカー、プリロードをビルド
- npm run unit で機能別テスト。単独では npm test -w @sumi/rss など
- npm test で全テスト。ディスプレイのない Linux では npm test -- --ozone-platform=headless --disable-gpu
- npm run linux で Linux の実行用ディレクトリ release/Sumi-linux を再生成。生成先は毎回置換されます。

## 使い方

### ウィンドウを集める

左上のウィンドウアイコンで新規作成します。タブを右クリックして「別ウィンドウに移動」も選べます。Sumi が複数ウィンドウのときはサイドバーの「ウィンドウを集める」を押すと、最小化中も含めて全タブが操作中のウィンドウに移動します。数字は現在のウィンドウ数です。

Web ページは再読み込みしません。各ウィンドウの内蔵設定画面に入力した値は移動しません。閉じる側に未保存のスクリプトがある場合は確認を表示します。手動でウィンドウを閉じた場合、保護・復元対象のタブは残りのウィンドウに移ります。再起動時の復元先は1ウィンドウです。

サイドバー上部のアイコンでウィンドウごとにサイドバーを隠せます。もう一度表示するには左上の同じアイコンを押します。ブックマーク画面では URL の一部で絞り込めます。

### タブ設定

タブを右クリックすると、システムのコンテキストメニューから設定を変更できます。

- 「常駐にする」は移動禁止、閉じる操作の禁止、起動時の復元の3項目を一括でオンにします。Slack や Discord はログインが完了してから設定してください。再認証で外部サイトに移動するときは移動禁止を一時解除します。
- 移動禁止はメインページのホスト名が変わる遷移を拒否します。サブドメインも区別します。画像や API 等の通信は対象外です。
- 閉じる操作の禁止はタブの閉じるボタンとアプリ内の閉じる要求に適用されます。アプリ自体は終了できます。
- 復元対象は最後の URL（クエリ・フラグメントを含む）、コンテナ、設定です。端末の library.json に平文で保存します。タブを閉じるか復元設定を外すと対象外になります。一時コンテナは保存できません。ページ内の編集状態や再認証不要の保証はありません。
- Gmail には「同じホストで再利用」も有効にしてください。新しいタブ、アドレスバー、ブックマーク、RSS などの宛先が同一コンテナ・同一ホストなら、そのタブに切り替えます。URL が違えば指定先へ移動します。Google Drive は別扱いです。複数アカウントを分ける場合は別コンテナにしてください。
- 再利用先はコンテナとホストの組ごとに1つ。後から指定したタブを優先し、既存の重複タブは閉じません。再利用タブが別ホストに移動した場合は再利用を解除します。外部からの通常の GET 遷移と別窓要求も再利用の対象です。POST は引き継ぎません。

### 基本操作

- 新しいタブをクリックし、検索欄の右側でコンテナを選択し、URL または検索語を入力。検索先は DuckDuckGo。コンテナを切り替えて移動すると別タブになります。左のドメイン名で折り畳み。個人と仕事は永続化、一時は全一時タブで終了まで共有。ブックマークと RSS は全体で共有。
- 左下の表示をクリックすると全コンテナの広告遮断を切替。既存ページは再読込してください。起動直後は Basic の内蔵ルール、Ghostery のリスト取得後は Full の通信遮断。Full は日次更新を起動時に試行。要素非表示は固定 CSS のみ。ポップアップ、ダウンロード、サイト権限は一律拒否。
- スクリプトは信頼できる JS を貼り付け、保存後に対象を確認して有効化し、再読み込みします。編集保存で停止。個人・仕事でスクリプトごとに隔離して実行します。一時タブは対象外。通常の JS は名前と URL パターン（`https://*.example.org/*` など）を指定し、メインフレームの document-end で実行します。
- `==UserScript==` 形式は `@name`、`@match`、`@exclude-match`、`@include` / `@exclude`（グロブ）、`@noframes`、`@run-at`（document-start / end / idle）に対応。`@match` または `@include` があると URL 欄より優先し、両方あれば両条件を満たす HTTP(S) ページに限定。既定は対象 iframe を含む document-idle。旧版で有効だったヘッダー付きスクリプトは再確認のため停止します。
- `@grant` は none、スタイル追加、基本情報、値の取得・保存・削除・一覧、リソースのテキスト・URL 取得、通信に対応（`GM_*` / `GM.*`）。none でもページの JS とは隔離されます。値はスクリプト・コンテナ別に端末に保存し、同期しません。保存 API 使用時は初期読み込みがあるため document-start でもページの JS が先に動く場合があります。
- `GM_xmlhttpRequest` / `GM.xmlHttpRequest` は `@connect` のホストとサブドメインに限定（省略時は同じホスト、`*` は全ホスト）。Cookie なし、リダイレクト不可、最大60秒。`@require` と `@resource` は HTTPS（ローカルのみ HTTP 可）、リダイレクト不可、各8 MiB まで。同じ URL は初回取得分を再利用するため、版を固定した信頼できる URL を指定してください。
- RSS は URL を登録し購読先を押して再取得。RSS / Atom の見出しとリンクのみ。ブラウザの Cookie を使わず直接取得します。
- Nostr は試験用 nsec を新規生成または入力。鍵の表示切替で控え、別端末で同じ鍵と wss リレーを指定。送信元で送信、宛先で受信。NIP-78 kind 30078、d=sumi/v1、NIP-44 自己暗号化。小規模なデータ向けの単一イベント。リレーの容量や保持期間に依存。競合解決、差分、バックアップなし。受信すると既存のブックマークとスクリプトは置換、全スクリプト停止。ローカルの library.json は平文。nsec はメモリのみ。HTTPS サイトに window.nostr.getPublicKey と signEvent の一部を提供。毎回確認。試験用以外の鍵や機密データは使用しないでください。
- macOS では ⌘T で新しいタブ、⌘N で新しいウィンドウ、⌘L でアドレスバーを選択、⌘[ と ⌘] で戻る・進む、⌘R で再読み込み、⌘D でブックマーク切替、⌃⌘S でサイドバー切替、⌘W でタブを閉じます。ウィンドウを閉じるには ⇧⌘W を使います。サイドバーを隠していても「表示」メニューで各画面を開けます。再利用先がない別窓リンクは開けません。

開発中の未署名版です。通常のブラウザと同等の安全性は検証していません。自動更新なし。Electron と依存関係のライセンスは各配布物を参照。

### UI

外観と新しいタブの風景は OS のライト／ダークモードに連動します。アイコンは Lucide React、スイッチは HTML 標準のチェックボックスを使用しています。CodeJar の編集欄も OS に合わせて GitHub Light と GitHub Dark を切り替えます。Shiki の JavaScript 文法と JavaScript 正規表現エンジン（@shikijs/engine-javascript）を使用し、外部フォントや CDN は不要です。

タブとアドレスバーにページの favicon を表示します。各コンテナでページの指定画像を取得し、指定がない場合は /favicon.ico を試します。非対応形式・取得失敗時は地球マークを表示します。外部の favicon 検索サービスは使いません。画像はブックマークや Nostr の同期データに含めません。
