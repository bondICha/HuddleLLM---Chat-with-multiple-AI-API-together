## HuddleLLM Desktop — Public beta / 一般公開ベータ

Try the standalone desktop app with two independent sidebars for sessions and model selection. Search titles and messages with **Ctrl+K**, start a new chat with **Ctrl+Shift+O**, and resume a multi-model chat with separate context for each model. Includes pinning, archiving and Markdown/JSON export.

- **Windows x64** — NSIS installer, requires WebView2. This beta is unsigned.
- **Linux** — choose the Debian package for amd64 (Intel/AMD) or arm64. Built on Ubuntu 24.04. Requires WebKitGTK 4.1 and an unlocked Secret Service keyring.
- **Data** — settings and history are encrypted locally with a key in the OS credential store. Back up before testing. Full JSON exports include **unencrypted API keys and conversations**. Import replaces existing app data. File attachments are not saved in session history.
- This desktop build contains no organization-specific profiles or Chrome network rules. It does not update the Chrome extension. Use SHA256SUMS.txt to check the downloads.

### 日本語

左端にセッション一覧、その隣にAI・ペア選択を配置しました。個別に折りたためます。Ctrl+Kで検索、Ctrl+Shift+Oで新しい会話を開始できます。複数AIの会話もそれぞれの文脈を保って再開できます。

Windowsはx64用の未署名インストーラーです。LinuxはIntel・AMD用のamd64、ARM用のarm64から選んでください。LinuxではWebKitGTK 4.1と、ロック解除済みのSecret Service対応キーリングが必要です。

**試用前にバックアップを取ってください。** 全データのJSONにはAPIキーと会話が平文で含まれます。ファイルを共有しないでください。インポートは既存データを置き換えます。添付ファイル本体は履歴に残りません。旧デスクトップ版と同時に起動しないでください。

会社別プリセットとChrome専用の通信ルールは同梱していません。
