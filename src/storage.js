// 保存先の抽象レイヤー。
// content script / options ページの両方からこのラッパー経由でのみ storage を触る。
// 保存先を chrome.storage.sync に集約しているため、ここを差し替えれば
// local / 外部API などへの移行も局所的に行える。
(function () {
  "use strict";

  const KEY_PREFIX = "vid:";
  const EXPORT_FORMAT = "yt-part-player";
  const EXPORT_VERSION = 1;

  function keyFor(videoId) {
    return KEY_PREFIX + videoId;
  }

  // 1件のデータ形を検証して正規化する。不正なら null。
  function normalizeEntry(data) {
    if (!data || typeof data !== "object") return null;
    const start = Number(data.start);
    const end = Number(data.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
    if (start < 0 || end <= start) return null;
    return {
      start,
      end,
      enabled: data.enabled !== false, // 既定は有効
    };
  }

  const Storage = {
    KEY_PREFIX,

    async getVideo(videoId) {
      const k = keyFor(videoId);
      const res = await chrome.storage.sync.get(k);
      return res[k] || null;
    },

    async setVideo(videoId, data) {
      const entry = normalizeEntry(data);
      if (!entry) throw new Error("invalid segment data");
      await chrome.storage.sync.set({ [keyFor(videoId)]: entry });
      return entry;
    },

    async removeVideo(videoId) {
      await chrome.storage.sync.remove(keyFor(videoId));
    },

    // { videoId: {start,end,enabled} } の形で全件返す
    async getAllVideos() {
      const all = await chrome.storage.sync.get(null);
      const out = {};
      for (const key of Object.keys(all)) {
        if (key.startsWith(KEY_PREFIX)) {
          out[key.slice(KEY_PREFIX.length)] = all[key];
        }
      }
      return out;
    },

    async exportToJson() {
      const videos = await this.getAllVideos();
      return {
        format: EXPORT_FORMAT,
        version: EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        videos,
      };
    },

    // mode: 'merge-import'(インポート優先) | 'merge-existing'(既存優先) | 'replace'(全置換)
    // 戻り値: { imported, skipped, total }
    async importFromJson(obj, mode = "merge-import") {
      if (!obj || obj.format !== EXPORT_FORMAT) {
        throw new Error("対応していないファイル形式です");
      }
      if (typeof obj.version !== "number" || obj.version > EXPORT_VERSION) {
        throw new Error("このバージョンには対応していません");
      }
      const incoming = obj.videos || {};
      const ids = Object.keys(incoming);

      const existing = await this.getAllVideos();
      const report = { imported: 0, skipped: 0, total: ids.length };

      if (mode === "replace") {
        // 既存の vid: キーを一掃
        const oldKeys = Object.keys(existing).map(keyFor);
        if (oldKeys.length) await chrome.storage.sync.remove(oldKeys);
      }

      const toSet = {};
      for (const id of ids) {
        const entry = normalizeEntry(incoming[id]);
        if (!entry) {
          report.skipped++;
          continue;
        }
        if (mode === "merge-existing" && existing[id]) {
          report.skipped++;
          continue;
        }
        toSet[keyFor(id)] = entry;
        report.imported++;
      }

      if (Object.keys(toSet).length) {
        await chrome.storage.sync.set(toSet);
      }
      return report;
    },

    // 変更監視。コールバックには { videoId, newValue, oldValue } を渡す。
    onVideoChanged(callback) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "sync") return;
        for (const key of Object.keys(changes)) {
          if (!key.startsWith(KEY_PREFIX)) continue;
          callback({
            videoId: key.slice(KEY_PREFIX.length),
            newValue: changes[key].newValue || null,
            oldValue: changes[key].oldValue || null,
          });
        }
      });
    },
  };

  // content script・拡張ページ双方から参照できるようにグローバルへ
  globalThis.YTPPStorage = Storage;
})();
