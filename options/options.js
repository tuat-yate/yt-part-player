// オプションページ: 一覧表示 + インポート/エクスポート
(function () {
  "use strict";

  const Storage = globalThis.YTPPStorage;
  const rowsEl = document.getElementById("rows");
  const countEl = document.getElementById("count");
  const ioStatusEl = document.getElementById("io-status");
  const fileEl = document.getElementById("file");
  const importModeEl = document.getElementById("import-mode");

  function fmt(totalSeconds) {
    if (!Number.isFinite(totalSeconds)) return "-";
    const whole = Math.floor(totalSeconds);
    const frac = totalSeconds - whole;
    const h = Math.floor(whole / 3600);
    const m = Math.floor((whole % 3600) / 60);
    const s = whole % 60;
    const pad = (n) => String(n).padStart(2, "0");
    let out = h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
    if (frac > 0) out += "." + Math.round(frac * 10);
    return out;
  }

  function setIoStatus(msg, kind = "") {
    ioStatusEl.textContent = msg;
    ioStatusEl.className = "status" + (kind ? " " + kind : "");
  }

  async function render() {
    const videos = await Storage.getAllVideos();
    const ids = Object.keys(videos).sort();
    rowsEl.textContent = "";
    countEl.textContent = `${ids.length} 件`;

    if (ids.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 5;
      td.className = "muted";
      td.textContent = "まだ登録がありません。YouTubeの動画ページで区間を保存してください。";
      tr.appendChild(td);
      rowsEl.appendChild(tr);
      return;
    }

    for (const id of ids) {
      const v = videos[id];
      const tr = document.createElement("tr");

      const tdVid = document.createElement("td");
      const a = document.createElement("a");
      a.className = "vid";
      a.href = `https://www.youtube.com/watch?v=${id}`;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = id;
      tdVid.appendChild(a);

      const tdStart = document.createElement("td");
      tdStart.textContent = fmt(v.start);

      const tdEnd = document.createElement("td");
      tdEnd.textContent = fmt(v.end);

      const tdEnabled = document.createElement("td");
      tdEnabled.textContent = v.enabled === false ? "オフ" : "オン";

      const tdDel = document.createElement("td");
      const del = document.createElement("button");
      del.textContent = "削除";
      del.addEventListener("click", async () => {
        await Storage.removeVideo(id);
        render();
      });
      tdDel.appendChild(del);

      tr.append(tdVid, tdStart, tdEnd, tdEnabled, tdDel);
      rowsEl.appendChild(tr);
    }
  }

  // エクスポート
  document.getElementById("export").addEventListener("click", async () => {
    const data = await Storage.exportToJson();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `yt-part-player-${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setIoStatus("エクスポートしました", "ok");
  });

  // インポート（ファイル選択 → 読み込み）
  document.getElementById("import").addEventListener("click", () => fileEl.click());

  fileEl.addEventListener("change", async () => {
    const file = fileEl.files && fileEl.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const obj = JSON.parse(text);
      const report = await Storage.importFromJson(obj, importModeEl.value);
      setIoStatus(
        `インポート完了: ${report.imported}件 / スキップ ${report.skipped}件（全${report.total}件）`,
        "ok"
      );
      render();
    } catch (e) {
      setIoStatus("インポート失敗: " + e.message, "error");
    } finally {
      fileEl.value = ""; // 同じファイルを再選択できるように
    }
  });

  // 別端末・別タブでの変更を反映
  Storage.onVideoChanged(() => render());

  render();
})();
