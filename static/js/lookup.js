// lookup.js — 查詢 / 取消預約 Modal

import * as api from "./api.js";
import { esc, showToast } from "./utils.js";

export function initLookup() {
  const lookupModal = document.getElementById("lookupModal");

  document.getElementById("btnLookup")?.addEventListener("click", () => {
    document.getElementById("lookupPid").value = "";
    document.getElementById("lookupBox").textContent =
      "請輸入身分證字號後按「查詢」。";
    lookupModal.classList.add("show");
  });
  document.getElementById("lookupClose")?.addEventListener("click", () => {
    lookupModal.classList.remove("show");
  });

  document.getElementById("lookupDo")?.addEventListener("click", doLookup);
  document.getElementById("lookupPid")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") doLookup();
  });
}

async function doLookup() {
  const pid = document.getElementById("lookupPid").value.trim().toUpperCase();
  const box = document.getElementById("lookupBox");

  if (!pid) {
    box.textContent = "請先輸入身分證字號。";
    return;
  }

  box.textContent = "查詢中…";
  try {
    const { status, ok, data } = await api.fetchBookings(pid);

    if (status === 404) {
      box.textContent = "查無此身分證號。";
      return;
    }
    if (!ok) throw new Error(`HTTP ${status}`);

    if (data === null) {
      box.textContent = "伺服器未回傳資料（可能身分證號不存在或查詢錯誤）。";
      return;
    }
    if (!Array.isArray(data)) {
      box.textContent = "回傳格式錯誤。";
      return;
    }
    if (data.length === 0) {
      box.textContent = "查無預約紀錄。";
      return;
    }

    renderBookingTable(box, data, pid);
  } catch (err) {
    console.error(err);
    box.textContent = "查詢失敗，請稍後再試。";
  }
}

// 產生預約卡片清單（每筆一張卡，手機上比表格好讀）
const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];

function renderBookingTable(container, rows, pid) {
  if (!container) return;

  container.innerHTML = `
    <div class="lookup-list">
      ${rows
        .map((r) => {
          const id = r.id ?? r.reserve_id ?? "";
          const date = (r.reserve_date ?? r.date ?? "").toString();
          const wd = date ? WEEKDAY[new Date(`${date}T00:00:00`).getDay()] : "";
          const time = r.time ?? ""; // 自選號模式才有時間
          const no = r.no ? `${r.no}號` : "—";
          const when = `${date}${wd ? `（${wd}）` : ""}${time ? ` ${time}` : ""}`;
          return `
          <div class="lookup-card" data-when="${esc(when)}" data-period="${esc(r.period ?? "")}"
               data-doctor="${esc(r.doctor ?? "")}" data-no="${esc(no)}">
            <div class="lookup-info">
              <div class="lookup-when">${esc(when)}</div>
              <div class="lookup-detail">
                ${esc(r.period ?? "")}・${esc(r.doctor ?? "")}・<span class="lookup-no">${esc(no)}</span>
              </div>
            </div>
            <button class="btn-danger btn-cancel" data-id="${esc(id)}">取消預約</button>
          </div>`;
        })
        .join("")}
    </div>
  `;

  const list = container.querySelector(".lookup-list");
  if (!list) return;

  list.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-cancel");
    if (!btn) return;

    const id = btn.getAttribute("data-id");
    if (!id) return;

    // 取該筆資訊，顯示在確認訊息裡
    const card = btn.closest(".lookup-card");
    const d = card?.dataset ?? {};

    const ok = window.confirm(
      `確定要取消這筆預約嗎？\n\n日期：${d.when}\n班別：${d.period}\n醫師：${d.doctor}\n號碼：${d.no}`,
    );
    if (!ok) return;

    btn.disabled = true;
    try {
      await api.cancelBooking(id, pid);
      card?.remove();
      showToast("已取消預約", "success");
    } catch (err) {
      console.error(err);
      btn.disabled = false;
      showToast("取消失敗", "error");
    }

    // 最後一筆取消完就直接關閉視窗（還有剩才留著讓使用者繼續取消）
    if (!list.querySelector(".lookup-card")) {
      document.getElementById("lookupModal").classList.remove("show");
    }
  });
}
