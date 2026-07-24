// progress.js — 看診進度表（每 10 秒自動更新）

import * as api from "./api.js";
import { esc } from "./utils.js";

export function initProgress() {
  const iconEl = document.getElementById("refreshIcon");
  const timeEl = document.getElementById("refreshTime");
  const tbody = document.getElementById("progressTbody");
  if (!iconEl || !timeEl || !tbody) return;

  function startRefreshing() {
    iconEl.classList.add("is-refreshing");
    iconEl.setAttribute("aria-label", "更新中");
  }

  function stopRefreshing() {
    iconEl.classList.remove("is-refreshing");
    iconEl.setAttribute("aria-label", "更新已完成");
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    timeEl.textContent = `上次更新 ${hh}:${mm}:${ss}`;
  }

  function renderProgress(rows) {
    if (!rows?.length) {
      tbody.innerHTML = `<tr><td colspan="3" style="opacity:.7;">目前無資料</td></tr>`;
      return;
    }
    tbody.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td>${esc(r.doctor ?? "")}</td>
        <td>${esc(r.current_no ?? "-")}</td>
        <td>${esc(r.waiting_count ?? 0)}</td>
      </tr>`,
      )
      .join("");
  }

  async function refreshOnce() {
    startRefreshing();
    try {
      renderProgress(await api.fetchProgress());
    } catch (err) {
      console.error("進度表更新失敗:", err);
      tbody.innerHTML = `<tr><td colspan="3" style="color:#b00020;">載入失敗</td></tr>`;
    } finally {
      stopRefreshing();
    }
  }

  refreshOnce();
  setInterval(refreshOnce, 10000);
}
