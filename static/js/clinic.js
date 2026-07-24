// clinic.js — 診所標題 / 電話 / 地址

import * as api from "./api.js";
import { esc } from "./utils.js";

function buildTelHref(phone) {
  const normalized = phone.trim().replace(/(?!^\+)[^\d]/g, ""); // 保留開頭 +，其餘移除非數字
  return `tel:${normalized}`;
}
function buildMapsHref(address) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export function initClinic() {
  loadClinicTitle();

  // 事件委派：地圖連結開啟前確認
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[data-confirm-map="true"]');
    if (!a) return;
    const addrTxt = a.textContent.trim();
    const ok = window.confirm(`要在地圖中開啟這個地址嗎？\n\n${addrTxt}`);
    if (!ok) e.preventDefault();
  });
}

async function loadClinicTitle() {
  const el = document.getElementById("clinicTitle");
  const telEl = document.getElementById("clinicTelephone");
  const addrEl = document.getElementById("clinicAddress");
  const fallbackTitle = "某某中醫診所 預約掛號系統";

  try {
    const data = await api.fetchClinic();

    const name = (data?.name || data?.clinic_name || "").trim();
    const telephone = (data?.telephone || data?.tel || "").trim();
    const address = (data?.address || data?.addr || "").trim();

    // 標題
    if (name) {
      el.innerHTML = `${esc(name)}<br><small style="color:#555;font-weight:normal;">預約掛號系統</small>`;
      document.title = `${name} 網路預約掛號系統`;
    } else {
      el.textContent = fallbackTitle;
    }

    // 電話連結
    if (telEl) {
      telEl.innerHTML = "";
      if (telephone) {
        const a = document.createElement("a");
        a.href = buildTelHref(telephone);
        a.className = "tel-link";
        a.textContent = telephone;
        a.setAttribute("aria-label", `撥打 ${telephone}`);
        telEl.appendChild(a);
      } else {
        telEl.textContent = "—";
      }
    }

    // 地址連結（附開啟前確認）
    if (addrEl) {
      addrEl.innerHTML = "";
      if (address) {
        const a = document.createElement("a");
        a.href = buildMapsHref(address);
        a.className = "map-link";
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = address;
        a.setAttribute("data-confirm-map", "true");
        a.setAttribute("aria-label", `在 Google 地圖開啟：${address}`);
        addrEl.appendChild(a);
      } else {
        addrEl.textContent = "—";
      }
    }
  } catch (err) {
    console.error("loadClinicTitle failed:", err);
    el.textContent = fallbackTitle;
    if (telEl) telEl.textContent = "電話載入失敗";
    if (addrEl) addrEl.textContent = "地址載入失敗";
  }
}
