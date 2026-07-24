// roster.js — 醫師門診表 Modal（月份/醫師過濾、點醫師直接預約）

import * as api from "./api.js";
import { normName, toList } from "./utils.js";
import { openBookingModalWithPreset } from "./booking.js";

let rosterRows = []; // 目前月份的 rows，給醫師過濾重繪用
const rosterCache = {}; // 月份快取

// 讓顏色對同一醫師固定（依出現順序分配，相鄰色相刻意拉開）
const doctorColors = {};
let colorIndex = 0;
const colorPalette = [
  "#1565c0", // 藍
  "#e65100", // 橘
  "#2e7d32", // 綠
  "#6a1b9a", // 紫
  "#c62828", // 紅
  "#00838f", // 藍綠
  "#4e342e", // 棕
  "#ad1457", // 桃紅
  "#37474f", // 藍灰
  "#827717", // 橄欖
];
function getDoctorColor(name) {
  if (!doctorColors[name]) {
    doctorColors[name] = colorPalette[colorIndex++ % colorPalette.length];
  }
  return doctorColors[name];
}

export function initRoster() {
  const rosterModal = document.getElementById("rosterModal");
  const btnRoster = document.getElementById("btnRoster");
  const rosterClose = document.getElementById("rosterClose");
  const rosterRefresh = document.getElementById("rosterRefresh");
  const rosterMonth = document.getElementById("rosterMonth");
  const rosterDoctor = document.getElementById("rosterDoctor");
  const rosterTableBody = document.querySelector("#rosterTable tbody");

  if (!btnRoster || !rosterModal) return;

  // 月份預設值（YYYY-MM）
  const d = new Date();
  if (rosterMonth)
    rosterMonth.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

  function populateDoctorSelectFromRows(rows) {
    if (!rosterDoctor) return;
    const set = new Set();
    for (const r of rows) {
      toList(r.morning).forEach((n) => n && set.add(n));
      toList(r.noon).forEach((n) => n && set.add(n));
      toList(r.night).forEach((n) => n && set.add(n));
    }
    rosterDoctor.innerHTML = `<option value="all">全部醫師</option>`;
    [...set].sort().forEach((name) => {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      rosterDoctor.appendChild(opt);
    });
  }

  async function loadRosterRows(year, month) {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    if (rosterCache[key]) return rosterCache[key];

    rosterTableBody.innerHTML = `<tr><td colspan="5">載入中…</td></tr>`;
    const rows = await api.fetchRoster(year, month);
    rosterCache[key] = rows;
    return rows;
  }

  async function loadRoster({ refresh = false } = {}) {
    const ym = rosterMonth?.value || "";
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) {
      // 行動裝置挑 month 時值可能還沒定好，稍後重試
      setTimeout(() => loadRoster({ refresh }), 50);
      return;
    }
    const [year, month] = ym.split("-").map(Number);
    const key = `${year}-${String(month).padStart(2, "0")}`;

    try {
      if (refresh) delete rosterCache[key];
      const rows = await loadRosterRows(year, month);
      rosterRows = rows; // 存起來給醫師下拉即時重繪用

      if (refresh || rosterDoctor.options.length <= 1) {
        populateDoctorSelectFromRows(rows);
      }
      renderRosterTable(rows, rosterDoctor?.value || "all");
    } catch (err) {
      console.error("載入門診表失敗：", err);
      rosterTableBody.innerHTML = `<tr><td colspan="5">載入失敗</td></tr>`;
    }
  }

  // Modal 開關
  function openRosterModal() {
    rosterModal.classList.add("show");
    document.addEventListener("keydown", onEscClose);
    loadRoster({ refresh: true }); // 開啟時強制重載＋重建醫師清單
  }
  function closeRosterModal() {
    rosterModal.classList.remove("show");
    document.removeEventListener("keydown", onEscClose);
  }
  function onEscClose(e) {
    if (e.key === "Escape") closeRosterModal();
  }

  btnRoster.addEventListener("click", openRosterModal);
  rosterClose?.addEventListener("click", closeRosterModal);
  rosterModal.addEventListener("click", (e) => {
    if (e.target === rosterModal) closeRosterModal(); // 點 backdrop 關閉
  });

  rosterRefresh?.addEventListener("click", () => loadRoster({ refresh: true }));
  rosterMonth?.addEventListener("change", () => loadRoster({ refresh: true }));

  // 醫師切換：只重繪，不打 API
  rosterDoctor?.addEventListener("change", () => {
    renderRosterTable(rosterRows, rosterDoctor.value || "all");
  });

  // 點醫師按鈕 → 自動開啟預約 modal 並預選日期、班別、醫師
  rosterTableBody?.addEventListener("click", (e) => {
    const btn = e.target.closest(".doctor-btn-colored");
    if (!btn) return;

    const tr = btn.closest("tr");
    if (!tr) return;

    const tds = [...tr.children];
    const colIdx = tds.indexOf(btn.closest("td")); // 判斷是哪一班
    const dateStr = tr.dataset.date; // 完整 YYYY-MM-DD（存在 dataset，非畫面文字）
    const period = colIdx === 2 ? "早班" : colIdx === 3 ? "午班" : "晚班";
    const doctorName = btn.dataset.doctor || btn.textContent.trim();

    if (!dateStr || !doctorName) return;

    closeRosterModal();
    openBookingModalWithPreset(dateStr, period, doctorName);
  });
}

function renderRosterTable(rows, doctor = "all") {
  const body = document.querySelector("#rosterTable tbody");
  if (!body) return;

  body.innerHTML = "";
  if (!rows?.length) {
    body.innerHTML = `<tr><td colspan="5">沒有資料</td></tr>`;
    return;
  }

  const who = normName(doctor);
  const frag = document.createDocumentFragment();
  let count = 0;

  const makeDoctorCell = (arr) => {
    const td = document.createElement("td");
    const list = toList(arr);
    if (!list.length) {
      td.textContent = "—";
      return td;
    }
    list.forEach((name, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "doctor-btn-colored";
      btn.dataset.doctor = name;
      btn.textContent = name;
      btn.style.backgroundColor = getDoctorColor(name);
      td.appendChild(btn);
      if (i < list.length - 1) td.appendChild(document.createElement("br"));
    });
    return td;
  };

  for (const r0 of rows) {
    // 非 all 時只保留該醫師，三欄都沒命中就跳過整列
    let m = toList(r0.morning),
      n = toList(r0.noon),
      t = toList(r0.night);
    if (who !== "all") {
      m = m.filter((x) => x === who);
      n = n.filter((x) => x === who);
      t = t.filter((x) => x === who);
      if (!m.length && !n.length && !t.length) continue;
    }

    const tr = document.createElement("tr");
    tr.dataset.date = r0.date; // 完整 YYYY-MM-DD，供點擊預約時使用
    const td = (txt) => {
      const e = document.createElement("td");
      e.textContent = txt;
      return e;
    };
    tr.append(
      td(r0.date.slice(5)), // 畫面只顯示 MM-DD
      td(r0.weekday),
      makeDoctorCell(m),
      makeDoctorCell(n),
      makeDoctorCell(t),
    );
    frag.appendChild(tr);
    count++;
  }

  if (count === 0) {
    body.innerHTML = `<tr><td colspan="5">沒有符合條件的門診</td></tr>`;
    return;
  }
  body.appendChild(frag);
}
