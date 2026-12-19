# HuddleLLM デスクトップ版

Rust と Tauri 2 のアプリです。Chrome 版、VS Code 版と同じ React 画面、チャット処理、プロバイダー設定を `packages/core` から読み込みます。デスクトップ版のファイル選択、HTTP 通信、ウィンドウ管理、データ保存には Tauri と Rust を使います。

## 起動

Node.js 22 以降と npm、Rust 1.94 以降、および [Tauri の OS 別ビルド環境](https://v2.tauri.app/start/prerequisites/) を用意してください。各コマンドはリポジトリのルートで実行します。

```sh
npm ci
npm run dev:desktop
```

Linux では WebKitGTK 4.1 と D-Bus の開発用パッケージが必要です。Debian / Ubuntu では次のように導入できます。

```sh
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libgtk-3-dev libssl-dev librsvg2-dev libdbus-1-dev
```

実行には、ログイン中のユーザーが利用できる Secret Service（例として GNOME Keyring）が必要です。Rust の複数バージョンがある場合、`rustc --version` と `cargo --version` を確認してください。Ubuntu でバージョン別パッケージを使う場合の起動例です。

```sh
PATH=/usr/lib/rust-1.97/bin:$PATH npm run dev:desktop
```

## データ移行

1. Chrome 版の設定で「全データ」の「エクスポート」を選び、`huddlellm.json` を保存します。
2. デスクトップ版を開きます。初回は設定画面が表示されます。既存データを残したい場合は先に別のファイルへ書き出してください。
3. 「データの移行とバックアップ」から「全データ」の「インポート」を選び、JSON を開きます。上書き確認後、件数を確認し、再読み込みします。
4. API 設定と履歴を確認し、使いたいモデルを選んで送信します。

**全データの JSON は API キーや会話履歴を平文で含みます。** 共有や Git への追加を避け、安全に保管してください。設定だけを移すときは「テンプレート」で API キー欄を空にして書き出せます。

設定と履歴はアプリのデータディレクトリにある `huddlellm.sqlite3` 内で、値ごとに AES-256-GCM で暗号化されます。鍵は OS の資格情報ストアに保存されます。鍵を失うとデータベースを復号できません。機種変更前には必ずエクスポートしてください。言語やテーマ、ズームなど一部の表示設定は WebView のローカルストレージに保存されます。Chrome の同期、アドレスバー検索、サイドパネルは使用しません。

## 操作

| 操作 | 機能 |
| --- | --- |
| `Alt+1` | All-In-One |
| `Alt+2` | 履歴 |
| `Alt+3` | 設定 |
| `/btw 質問` | 現在の会話を参照して別ウィンドウで追加質問 |

## ビルドとテスト

```sh
npm run build:desktop
npm run build:desktop -- --bundles deb
npm run build:desktop -- --no-bundle
npm run test:desktop
npm test
```

上のビルドコマンドは順に、実行環境向けのパッケージ、Linux の Debian パッケージ、実行ファイルのみを生成します。実行ファイルは `packages/desktop/src-tauri/target/release/`、インストーラーはその下の `bundle/` に出力されます。ルートの `npm run build` は各ワークスペースのフロントエンドと VS Code 拡張ホストを検証します。

デスクトップ版は、ローカルの会社別プリセットを標準では組み込みません。社内向けに `packages/core/config/company-profiles.ts` を含める場合だけ、ビルド時に環境変数 `HUDDLELLM_COMPANY_PROFILES=1` を指定してください。組み込んだ情報はパッケージの利用者から読み取れます。
