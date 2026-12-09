# ゆるヨガ

朝・晩のストレッチをゆるく続けるための個人用PWA。
ビルド不要の HTML / CSS / JavaScript だけで動きます（Node.js 不要）。

## ファイル構成

| ファイル | 役割 |
|---|---|
| `index.html` | 画面の土台・タブバー |
| `app.js` | 画面（今日／記録／写真／設定）と操作 |
| `db.js` | IndexedDB への保存、バックアップの書き出し・読み込み |
| `icons.js` | 線アイコン |
| `styles.css` | デザイン |
| `sw.js` | オフライン用 Service Worker |
| `manifest.webmanifest`, `icons/` | ホーム画面アイコンなど |
| `tools/serve.ps1` | PCで動作確認するための簡易サーバー（公開には不要） |

## PCで動かす

```powershell
powershell -ExecutionPolicy Bypass -File tools\serve.ps1
```

ブラウザで http://localhost:5173 を開きます。

## iPhoneで使う（GitHub Pages で公開）

1. GitHub にログインし、新しいリポジトリを作る（例：`yuru-yoga`。Public）
2. 「uploading an existing file」から、このフォルダの中身をすべてドラッグ＆ドロップして Commit
   （`tools/` と `README.md` はあってもなくてもOK）
3. リポジトリの **Settings → Pages** で Source を「Deploy from a branch」、Branch を `main` / `/(root)` にして Save
4. 1〜2分後に `https://<ユーザー名>.github.io/yuru-yoga/` が使えるようになる
5. iPhone の Safari でそのURLを開き、共有ボタン → **ホーム画面に追加**
6. ホーム画面のアイコンから起動 → 一度開けば以降は機内モードでも動きます

> 公開されるのはアプリのプログラムだけです。記録や写真は各端末の中にだけ保存され、GitHub には送られません。

## アプリを更新したとき

ファイルを直したら `sw.js` の `VERSION` を `'v2'` のように上げてからアップロードしてください。
iPhone側はアプリを1〜2回開き直すと新しい版に切り替わります。

## バックアップ

設定 → バックアップ →「書き出す」で、記録・写真・メモ・設定をまとめた `.json` ファイルを作れます。
共有シートから「"ファイル"に保存」で iCloud Drive などに置いておくと安心です。
「読み込む」でそのファイルを選ぶと、今のデータを置き換えて元に戻せます。
