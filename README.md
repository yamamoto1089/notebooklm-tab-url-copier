# NotebookLM Tab URL Copier

アクティブな Chrome ウィンドウで開いているタブの URL を、NotebookLM に貼り付けやすい形でコピーする拡張機能です。

## 機能

- アクティブな Chrome ウィンドウのタブだけを対象にします。
- `http://` と `https://` の URL だけを抽出します。
- URL は 1 行に 1 件でコピーします。
- 重複 URL は最初の 1 件だけ残します。
- ポップアップでコピー対象件数と除外件数を表示します。

## 開発

```bash
pnpm install
pnpm build
```

## Chrome への読み込み

1. Chrome で `chrome://extensions/` を開きます。
2. 右上の「デベロッパーモード」を有効にします。
3. 「パッケージ化されていない拡張機能を読み込む」から、このディレクトリを選択します。
4. 拡張機能のポップアップを開き、URL一覧を確認して「コピー」を押します。

## ディレクトリ構成

```text
manifest.json
popup.html
popup.css
src/popup.ts
dist/popup.js
icons/
```
