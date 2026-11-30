# Pythonless で ChromeBook向けに GitHub Pagesを使う手順

ターミナルは使わず、次の手順で公開できます。

1. GitHubリポジトリのページを開く。
2. `Settings` → `Pages` を開く。
3. `Build and deployment` の `Source` を `Deploy from a branch` にする。
4. Branchを `feature/browser-open-world-game` と `/ (root)` にする。
5. `Save` を押す。

数分後、Pagesが発行したURLへアクセスしてください。

## ローカル確認

コードエディタ上の Live Server 拡張や、GitHub Pagesが最も簡単です。
このデモは追加ライブラリやビルド工程を使わないため、ファイルをブラウザへ開くこともできます。
