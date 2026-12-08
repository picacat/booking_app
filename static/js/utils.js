// utils.js — 純工具函式，不碰 API、不持有狀態

// HTML 跳脫：所有「來自 API / 資料庫的文字」要塞進 innerHTML 前都必須過這層
export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

export const pad = (n) => n.toString().padStart(2, "0");

export const fmt = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const sameDate = (a, b) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

// 台灣身分證基本檢核（僅格式；如需更嚴謹可加入權重檢查）
// export function isValidTWId(s) {
//   if (!s) return false;
//   return /^[A-Z][12]\d{8}$/.test(s.toUpperCase());
// }

// 身分證／居留證格式檢核（僅格式，不驗檢查碼）
//   身分證：       A123456789（第 2 碼 1、2）
//   新式居留證：   A812345678（第 2 碼 8、9，2021 年起與身分證同格式）
//   舊式居留證：   AB12345678（第 2 碼 A～D）
export function isValidTWId(s) {
  if (!s) return false;
  return /^[A-Z][1289A-D]\d{8}$/.test(s.toUpperCase());
}

// 清除零寬字元 / 全形空白後 trim
export function normName(s) {
  return (s ?? "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\u3000/g, " ")
    .trim();
}

export function toList(v) {
  if (Array.isArray(v)) return v.filter(Boolean).map(normName);
  const s = normName(v);
  return s ? [s] : [];
}

// 等待元素出現（用於等班別或醫師按鈕載入）
export const waitFor = (selector, timeout = 5000) =>
  new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      const el = document.querySelector(selector);
      if (el) return resolve(el);
      if (Date.now() - start > timeout)
        return reject(new Error(`waitFor timeout: ${selector}`));
      setTimeout(check, 80);
    };
    check();
  });

export function showToast(message, type = "info") {
  const toast = document.getElementById("toast");
  if (!toast) return;

  const iconMap = { success: "✅", error: "❌", info: "ℹ️" };

  toast.className = `toast ${type} show`;
  toast.innerHTML = `<i>${iconMap[type] || "ℹ️"}</i><span>${esc(message)}</span>`;

  clearTimeout(toast._hideTimer);
  toast._hideTimer = setTimeout(() => toast.classList.remove("show"), 3000);
}
