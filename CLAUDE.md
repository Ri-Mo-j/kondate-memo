# 献立メモ

スマホで毎日使う献立アプリ。`main` がそのまま GitHub Pages(https://ri-mo-j.github.io/kondate-memo/ )で公開される。

## 前提
- アプリ本体は `index.html` 1つ。ビルドなし・外部ライブラリなし・サーバーなし。
- PWAの仕組み上、別ファイルが必要なものだけ分けている: `sw.js`(オフライン)、`manifest.webmanifest`、`icons/`。
- `package.json` はテスト専用。アプリに npm の依存を持ち込まない。
- 有料サービスやAPIキーが必要なものは使わない。

## 保存データ(壊さないこと)
利用者のデータは端末の localStorage にしかない。

| キー | 形式 |
|---|---|
| `kondate.dishes` | `[{ id, name, tags: [文字列] }]` 公開当初からの形式。変えない |
| `kondate.log` | `[{ date: 'YYYY-MM-DD', dishId }]` つくる記録 |
| `*.broken` | 読めなかったデータの退避先 |

- 新しい情報は別キーに足す。旧版に戻しても動く状態を保つ。
- 知らない項目や想定外の要素も、消さずに残す。
- 日付は端末の地域の日付を使う(`toISOString()` はUTCなので使わない)。
- `tests/fixtures/legacy-index.html` は公開当初の版の写し。互換テストに使うので編集しない。

## オフライン(sw.js)
- 通信できれば常に最新、できない・3秒応答がないときは保存済みを表示する。`index.html` の更新だけなら `sw.js` の変更は不要。
- アプリが読むファイルを増やしたら `ASSETS` に足す。
- github.io は他のアプリとドメインを共有する。`kondate-memo-` で始まらないキャッシュに触らない。

## テスト
- `npm ci && npm test`。合否は目視ではなく自動テストで決める。GitHub Actions(`.github/workflows/test.yml`)でもPRごとと `main` 更新時に動く。
- `android`(Chromium)と `iphone`(WebKit)で実行する。WebKitが入らない環境では `npm run test:android`、iPhone側はActionsで確認する。
- 機能の追加や不具合の修正には、必ずテストを足す。テストを通すために、テストを消したり緩めたりしない。

## 進め方
- 実装者とは別の、経緯を知らないエージェントが、スマホ画面サイズで操作テストとレビューをする。見つかった問題は自動テストにしてから直す。
- `main` へ直接 push しない。PRを作り、マージは持ち主がする。
- PRの説明は日本語で、スマホで読める長さにする。
