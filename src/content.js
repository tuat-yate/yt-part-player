// YT Part Player — content script
// 役割: watchページの検出 / video要素の制御 / 入力パネルの描画 / 区間再生の実行
(function () {
  "use strict";

  // 二重注入ガード（プリレンダ/再注入などで複数回走るのを防ぐ）
  if (globalThis.__ytppLoaded) return;
  globalThis.__ytppLoaded = true;

  const Storage = globalThis.YTPPStorage;
  const PANEL_ID = "ytpp-panel";

  // 現在状態
  let currentVideoId = null;
  let videoEl = null;
  let segment = null; // { start, end, enabled } | null
  let didInitialSeek = false; // ナビゲーションごとに開始位置へ一度だけ自動ジャンプ
  let advancing = false; // 終了時の「次へ」連打防止

  // ---- 時刻のパース / フォーマット ----------------------------------------

  // "1:35.5" / "1:02:03" / "90" / "90.5" を秒に変換。失敗で null。
  function parseTime(input) {
    if (input == null) return null;
    const s = String(input).trim();
    if (s === "") return null;
    const parts = s.split(":");
    if (parts.length > 3) return null;
    let seconds = 0;
    for (const part of parts) {
      const n = Number(part);
      if (!Number.isFinite(n) || n < 0) return null;
      seconds = seconds * 60 + n;
    }
    return seconds;
  }

  // 秒を "h:mm:ss(.s)" に。小数があれば小数第1位まで表示。
  function formatTime(totalSeconds) {
    if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "";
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

  // ---- ページ / 要素の検出 ------------------------------------------------

  function getVideoIdFromUrl() {
    if (location.pathname !== "/watch") return null;
    return new URLSearchParams(location.search).get("v");
  }

  function getVideoEl() {
    return document.querySelector("video.html5-main-video") || document.querySelector("video");
  }

  function isAdShowing() {
    const player = document.querySelector(".html5-video-player");
    return !!(player && player.classList.contains("ad-showing"));
  }

  // セレクタが現れるまで待つ簡易ヘルパ
  function waitFor(getter, { timeout = 10000, interval = 200 } = {}) {
    return new Promise((resolve) => {
      const found = getter();
      if (found) return resolve(found);
      const start = Date.now();
      const timer = setInterval(() => {
        const el = getter();
        if (el || Date.now() - start > timeout) {
          clearInterval(timer);
          resolve(el || null);
        }
      }, interval);
    });
  }

  // ---- 区間再生ロジック ---------------------------------------------------

  // プレーヤーの「次の動画」ボタンで次へ進む。進めなければ false。
  function goToNextVideo() {
    const btn = document.querySelector(".ytp-next-button");
    if (!btn) return false;
    if (btn.getAttribute("aria-disabled") === "true") return false;
    btn.click();
    return true;
  }

  function onTimeUpdate() {
    if (!segment || !segment.enabled || isAdShowing() || !videoEl) return;
    if (videoEl.currentTime >= segment.end) {
      if (advancing) return; // 遷移待ちの間の重複発火を無視
      advancing = true;
      if (!goToNextVideo()) {
        // 次の動画が無ければ従来どおり停止
        videoEl.pause();
        advancing = false;
      }
    }
  }

  // 有効な区間があれば開始位置へジャンプ（ナビゲーションごとに一度だけ）
  function seekToStartOnce() {
    if (didInitialSeek) return;
    if (!segment || !segment.enabled || isAdShowing() || !videoEl) return;
    if (videoEl.readyState < 1) return; // メタデータ未読込
    didInitialSeek = true;
    if (videoEl.currentTime < segment.start || videoEl.currentTime >= segment.end) {
      videoEl.currentTime = segment.start;
    }
  }

  function bindVideoListeners(el) {
    if (!el || el.dataset.ytppBound === "1") return;
    el.dataset.ytppBound = "1";
    el.addEventListener("timeupdate", onTimeUpdate);
    el.addEventListener("loadedmetadata", seekToStartOnce);
    // 既にメタデータがある場合に備えて即時試行
    seekToStartOnce();
  }

  // ---- パネル UI ----------------------------------------------------------

  function buildPanel() {
    const panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.innerHTML = `
      <div class="ytpp-header">
        <span class="ytpp-title">⏱ 区間再生</span>
        <label class="ytpp-toggle">
          <input type="checkbox" class="ytpp-enabled" />
          <span>ON</span>
        </label>
      </div>
      <div class="ytpp-row">
        <label class="ytpp-label">開始</label>
        <input type="text" class="ytpp-start" placeholder="0:00" />
        <button class="ytpp-btn ytpp-start-now" type="button">現在位置</button>
      </div>
      <div class="ytpp-row">
        <label class="ytpp-label">終了</label>
        <input type="text" class="ytpp-end" placeholder="0:00" />
        <button class="ytpp-btn ytpp-end-now" type="button">現在位置</button>
      </div>
      <div class="ytpp-actions">
        <button class="ytpp-btn ytpp-primary ytpp-save" type="button">保存</button>
        <button class="ytpp-btn ytpp-play" type="button">この区間を再生</button>
        <button class="ytpp-btn ytpp-clear" type="button">クリア</button>
      </div>
      <div class="ytpp-status"></div>
    `;
    wirePanel(panel);
    return panel;
  }

  function q(panel, sel) {
    return panel.querySelector(sel);
  }

  function setStatus(panel, msg, kind = "") {
    const el = q(panel, ".ytpp-status");
    el.textContent = msg;
    el.className = "ytpp-status" + (kind ? " ytpp-" + kind : "");
  }

  function readInputs(panel) {
    const start = parseTime(q(panel, ".ytpp-start").value);
    const end = parseTime(q(panel, ".ytpp-end").value);
    const enabled = q(panel, ".ytpp-enabled").checked;
    return { start, end, enabled };
  }

  function wirePanel(panel) {
    q(panel, ".ytpp-start-now").addEventListener("click", () => {
      if (videoEl) q(panel, ".ytpp-start").value = formatTime(videoEl.currentTime);
    });
    q(panel, ".ytpp-end-now").addEventListener("click", () => {
      if (videoEl) q(panel, ".ytpp-end").value = formatTime(videoEl.currentTime);
    });

    q(panel, ".ytpp-save").addEventListener("click", async () => {
      const { start, end, enabled } = readInputs(panel);
      if (start == null || end == null) {
        return setStatus(panel, "開始・終了を入力してください", "error");
      }
      if (end <= start) {
        return setStatus(panel, "終了は開始より後にしてください", "error");
      }
      try {
        segment = await Storage.setVideo(currentVideoId, { start, end, enabled });
        didInitialSeek = false; // 保存内容で再適用できるように
        setStatus(panel, "保存しました", "ok");
      } catch (e) {
        setStatus(panel, "保存に失敗しました", "error");
      }
    });

    q(panel, ".ytpp-play").addEventListener("click", () => {
      const { start, end, enabled } = readInputs(panel);
      if (start == null || end == null || end <= start) {
        return setStatus(panel, "有効な区間を入力してください", "error");
      }
      // 入力中の値で即試聴（保存はしない）
      segment = { start, end, enabled: enabled };
      advancing = false;
      if (videoEl) {
        videoEl.currentTime = start;
        videoEl.play();
        setStatus(panel, "区間を再生します", "ok");
      }
    });

    q(panel, ".ytpp-clear").addEventListener("click", async () => {
      await Storage.removeVideo(currentVideoId);
      segment = null;
      q(panel, ".ytpp-start").value = "";
      q(panel, ".ytpp-end").value = "";
      q(panel, ".ytpp-enabled").checked = false;
      setStatus(panel, "削除しました", "ok");
    });
  }

  function populatePanel(panel, seg) {
    q(panel, ".ytpp-start").value = seg ? formatTime(seg.start) : "";
    q(panel, ".ytpp-end").value = seg ? formatTime(seg.end) : "";
    q(panel, ".ytpp-enabled").checked = seg ? seg.enabled !== false : true;
    setStatus(panel, "");
  }

  async function ensurePanel() {
    let panel = document.getElementById(PANEL_ID);
    if (panel) return panel;
    const container = await waitFor(
      () => document.querySelector("#secondary.style-scope.ytd-watch-flexy") || document.querySelector("#secondary")
    );
    if (!container) return null;
    // await 中に別の init() が作っていないか再確認（同時遷移時の重複防止）
    panel = document.getElementById(PANEL_ID);
    if (panel) return panel;
    panel = buildPanel();
    container.prepend(panel);
    return panel;
  }

  function removePanel() {
    const panel = document.getElementById(PANEL_ID);
    if (panel) panel.remove();
  }

  // ---- 初期化 / ナビゲーション --------------------------------------------

  async function init() {
    const videoId = getVideoIdFromUrl();

    if (!videoId) {
      removePanel();
      currentVideoId = null;
      return;
    }

    currentVideoId = videoId;
    didInitialSeek = false;
    advancing = false;

    videoEl = await waitFor(getVideoEl);
    if (videoEl) bindVideoListeners(videoEl);

    segment = await Storage.getVideo(videoId);

    const panel = await ensurePanel();
    if (panel) populatePanel(panel, segment);

    seekToStartOnce();
  }

  // SPA遷移対応: YouTube独自イベント + URLポーリングの二重化
  let lastHref = location.href;

  function onNavigation() {
    if (location.href === lastHref && getVideoIdFromUrl() === currentVideoId) return;
    lastHref = location.href;
    init();
  }

  window.addEventListener("yt-navigate-finish", onNavigation);
  document.addEventListener("yt-navigate-finish", onNavigation);
  setInterval(() => {
    if (location.href !== lastHref) onNavigation();
  }, 1000);

  // 別端末での変更を反映
  Storage.onVideoChanged(({ videoId, newValue }) => {
    if (videoId !== currentVideoId) return;
    segment = newValue;
    const panel = document.getElementById(PANEL_ID);
    if (panel) populatePanel(panel, segment);
  });

  init();
})();
