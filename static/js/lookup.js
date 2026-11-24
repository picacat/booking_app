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

// 產生表格 + 操作列（取消）
function renderBookingTable(container, rows, pid) {
  if (!container) return;

  const html = `
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>日期</th>
            <th>班別</th>
            <th>醫師</th>
            <th style="text-align:center;">操作</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map((r) => {
              const id = r.id ?? r.reserve_id ?? "";
              const date = (r.reserve_date ?? r.date ?? "").toString();
              return `
              <tr data-row="${esc(id)}">
                <td>${esc(date)}</td>
                <td>${esc(r.period ?? "")}</td>
                <td>${esc(r.doctor ?? "")}</td>
                <td style="text-align:right;">
                  <button class="btn-danger btn-cancel" data-id="${esc(id)}">
                    取消預約
                  </button>
                </td>
              </tr>
            `;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;

  container.innerHTML = html;

  const table = container.querySelector(".table");
  if (!table) return;

  table.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-cancel");
    if (!btn) return;

    const id = btn.getAttribute("data-id");
    if (!id) return;

    // 取該列資訊，顯示在確認訊息裡
    const tr = btn.closest("tr");
    const date = tr?.children?.[0]?.textContent?.trim() ?? "";
    const period = tr?.children?.[1]?.textContent?.trim() ?? "";
    const doctor = tr?.children?.[2]?.textContent?.trim() ?? "";

    const ok = window.confirm(
      `確定要取消這筆預約嗎？\n\n日期：${date}\n班別：${period}\n醫師：${doctor}`,
    );
    if (!ok) return;

    btn.disabled = true;
    try {
      await api.cancelBooking(id, pid);
      tr?.remove();
      showToast("已取消預約", "success");
    } catch (err) {
      console.error(err);
      btn.disabled = false;
      showToast("取消失敗", "error");
    }

    // 最後一筆取消完就直接關閉視窗（還有剩才留著讓使用者繼續取消）
    if (!container.querySelectorAll("tbody tr").length) {
      document.getElementById("lookupModal").classList.remove("show");
    }

  });
}
