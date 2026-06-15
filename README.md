# YT Part Player

[English / 英語版](README.en.md)

YouTubeの特定の動画で、指定した区間だけを再生するChrome拡張機能です。
区間設定は `chrome.storage.sync` に保存され、同じGoogleアカウントでログインした端末間で自動同期されます。

## 機能

- 動画ごとに開始〜終了時刻を登録
- 登録した動画を開くと、自動で開始位置へジャンプし、終了したら次の動画へ進む(次が無ければ停止)
- 再生ページ内のパネルから登録(秒・時刻の直接入力 / 「現在位置」ボタン)
- オプションページで一覧表示・削除
- 設定のインポート / エクスポート (JSON)

## インストール（開発者モード）

1. Chrome で `chrome://extensions` を開く
2. 右上の「デベロッパーモード」をオン
3. 「パッケージ化されていない拡張機能を読み込む」→ このフォルダを選択

## 使い方

1. YouTubeの動画ページを開く(右側に「⏱ 区間再生」パネルが出ます)
2. 開始・終了を入力(`0:42`、`1:35.5`、`90` などの形式に対応，「現在位置」ボタンで再生中の位置をそのまま入力できます)
3. 「この区間を再生」で試聴 → 問題なければ「保存」
4. 次回以降、その動画を開くと区間だけが再生されます

## データ形式

`chrome.storage.sync` に動画ごとのキーで保存します。

```
vid:<videoId> = { start: <秒>, end: <秒>, enabled: <bool> }
```

エクスポートJSONの形式:

```json
{
  "format": "yt-part-player",
  "version": 1,
  "exportedAt": "2026-06-15T00:00:00.000Z",
  "videos": {
    "dQw4w9WgXcQ": { "start": 42, "end": 95.5, "enabled": true }
  }
}
```

## 構成

```
manifest.json          設定ファイル
src/storage.js         保存の抽象レイヤ（sync / import・export）
src/content.js         区間再生ロジック + 入力パネル
src/panel.css          パネルのスタイル
options/               一覧・インポート/エクスポートUI
icons/                 アイコン（scripts/generate_icons.py で再生成可）
```

## 既知の制約

- 区間の終了判定は `timeupdate`（約250ms間隔）依存のため、最大0.25秒ほど超過することがあります
- `chrome.storage.sync` の容量上限により、登録できるのは概ね1,000動画程度までです
