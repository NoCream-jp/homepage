# Astro Starter Kit: Basics

```sh
npm create astro@latest -- --template basics
```

> 🧑‍🚀 **Seasoned astronaut?** Delete this file. Have fun!

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
/
├── public/
│   └── favicon.svg
├── src
│   ├── assets
│   │   └── astro.svg
│   ├── components
│   │   └── Welcome.astro
│   ├── layouts
│   │   └── Layout.astro
│   └── pages
│       └── index.astro
└── package.json
```

To learn more about the folder structure of an Astro project, refer to [our guide on project structure](https://docs.astro.build/en/basics/project-structure/).

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |

## 👀 Want to learn more?

Feel free to check [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).

---

- lg以上の画面幅では2カラムとする

## Spotify API連携

`/bio` の Spotify セクションは、サイト管理者のSpotifyアカウントをサーバー側のCloudflare Pages Functions経由で表示します。訪問者がSpotifyへログインする必要はありません。

### 初回認可

1. Spotify Developer DashboardでClient IDとClient Secretを取得し、Redirect URIに `http://127.0.0.1:8888/callback` を登録する。
2. `.env.example` を `.env` にコピーし、Client IDとClient Secretを設定する。
3. `npm run spotify:auth` を実行する。
4. 表示されたURLをブラウザで開き、必要最小限の3つの権限を許可する。
5. ターミナルに表示された `SPOTIFY_REFRESH_TOKEN` を `.dev.vars` に追記する。

認可スクリプトは `state` を暗号学的乱数で生成して検証し、Refresh Tokenをファイルへ自動保存しません。Refresh TokenはGitへコミットしないでください。

### ローカル実行

`.dev.vars.example` を `.dev.vars` にコピーして値を設定したあと、Astroをビルドし、Cloudflare Pages Functionsのローカル実行環境で確認します。

```sh
npm run build
npx wrangler pages dev dist
```

### APIエンドポイント

| エンドポイント                 | 内容                       | キャッシュ |
| ------------------------------ | -------------------------- | ---------: |
| `/api/spotify/now-playing`     | 現在再生中の楽曲           |        5秒 |
| `/api/spotify/recently-played` | 直近7日間の最新10曲        |       10秒 |
| `/api/spotify/top-tracks`      | 直近7日間の再生回数トップ5 |       60秒 |

FunctionsはAccess Tokenをクライアントへ返さず、Spotify APIのレスポンスから画面表示に必要な項目だけを抽出します。Refresh Tokenの更新、401時の再取得、429時の `Retry-After`、Spotify API障害時の個別エラー表示にも対応しています。

SpotifyがRefresh Tokenをローテーションした場合は実行中のCloudflare isolate内で一時的に利用します。永続化が必要な場合は、認可スクリプトを再実行してCloudflare Pages Secretを更新してください。

本番ではCloudflare PagesのSecretsに `SPOTIFY_CLIENT_ID`、`SPOTIFY_CLIENT_SECRET`、`SPOTIFY_REFRESH_TOKEN` を設定してください。
