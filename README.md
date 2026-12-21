# Nitrogen Browser

Electron 製のデスクトップブラウザです。タブごとに「個人」「仕事」「一時」を選んで、同じサイトに別々のアカウントでログインできます。

開発中の未署名版です。自動更新はありません。

## 起動

[Bun 1.5.0](https://bun.com/docs/installation) を使い、リポジトリのルートで実行します。Electron は初回起動時にダウンロードされます。

```sh
bun install --frozen-lockfile
bun run start
```

Linux x86_64 の配布版は、展開後に一般ユーザーで `./nitrogen-browser` を実行します。

## 使い方

- **タブ**：「新しいタブ」で検索欄の右からコンテナを選び、URL または検索語を入力します。一時タブ同士は終了までセッションを共有します。
- **翻訳（Built with PLaMo）**：アドレスバーの翻訳ボタンでページを日本語に訳します。処理は端末内で行います。初回は [PLaMo Community License](https://plamo.preferredai.jp/info/plamo-community-license-ja) に同意すると、[モデル](https://huggingface.co/TeamFlaxia/plamo-3-translate-0.8b-onnx)（約 1.05 GB）をダウンロードします。
- **設定**：サイドバーの歯車からショートカットやサイトの権限を変更できます。
- **開発者ツール**：macOS は `⌥⌘I`、Linux は `Ctrl+Shift+I` で開閉します。ページを右クリックして「要素を検証」も選べます。

## 開発

`bun run test` で単体テスト、Electron シナリオ、スモークテストを順に実行します。拡張機能をすべて停止して起動するには `bun run start --disable-nitrogen-browser-extensions` を使います。プロファイルは通常起動と同じです。

[開発ガイド](AGENTS.md) · [設計と権限](ARCHITECTURE.md)
