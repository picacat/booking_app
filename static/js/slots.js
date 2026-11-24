// slots.js — 預約號碼表（自選號）
// 對外介面：
//   loadSlots(date, shift, doctor)  載入並顯示號碼表；回傳 { enabled, available }，結果過期時回傳 null
//                                   enabled 為 false 表示自動配號模式，不顯示號碼表
//   clearSlots()                    隱藏號碼表
//   getSelectedSlotNo()             目前選的號碼（沒選回傳 null）

import { fetchSlots } from "./api.js";

const TYPE_CLASS = { 初複診: "t-both", 初診: "t-first", 複診: "t-return" };
const TYPE_LABEL = { 初複診: "初複診皆可", 初診: "限初診", 複診: "限複診" };

let selectedNo = null;
let reqSeq = 0; // 只採用最新一次請求的結果

const $ = (id) => document.getElementById(id);

export function getSelectedSlotNo() {
  return $("slotsRow")?.hidden ? null : selectedNo;
}

export function clearSlots() {
  reqSeq++; // 讓還在路上的舊請求作廢
  selectedNo = null;
  const row = $("slotsRow");
  if (row) row.hidden = true;
  $("slotGrid")?.replaceChildren();
  $("slotLegend")?.replaceChildren();
}

export async function loadSlots(date, shift, doctor) {
  const seq = ++reqSeq;
  const row = $("slotsRow");
  const grid = $("slotGrid");
  if (!row || !grid) return null;

  selectedNo = null;
  // 先不展開，等確定是自選號模式才顯示，避免自動配號模式閃一下「載入中」
  grid.replaceChildren();
  $("slotLegend").replaceChildren();

  let data;
  try {
    data = await fetchSlots(date, shift, doctor);
  } catch (err) {
    console.error("讀取號碼失敗：", err);
    if (seq === reqSeq) {
      row.hidden = false;
      setMessage(grid, "號碼載入失敗，請稍後再試");
    }
    return seq === reqSeq ? { enabled: true, available: 0 } : null;
  }
  if (seq !== reqSeq) return null; // 使用者已改選其他班別或醫師

  if (!data.enabled) {
    // 自動配號模式：收起號碼表，由後端配號
    selectedNo = null;
    row.hidden = true;
    grid.replaceChildren();
    return { enabled: false, available: 0 };
  }

  row.hidden = false;
  return { enabled: true, available: render(data) };
}

// ===== 內部 =====

function setMessage(grid, text) {
  const span = document.createElement("span");
  span.className = "muted";
  span.textContent = text;
  grid.replaceChildren(span);
}

function render({ showTime, slots }) {
  const grid = $("slotGrid");

  if (!slots.length) {
    setMessage(grid, "此診次未開放網路預約號碼");
    return 0;
  }

  const available = slots.filter((s) => !s.taken);
  if (!available.length) {
    setMessage(grid, "此診次已額滿，請選擇其他時段");
    renderLegend(slots);
    return 0;
  }

  grid.replaceChildren(
    ...slots.map((s) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `slot ${TYPE_CLASS[s.type] || "t-both"}`;
      btn.dataset.no = s.no;

      const no = document.createElement("span");
      no.className = "slot-no";
      no.textContent = `${s.no}號`;
      btn.appendChild(no);

      const sub = document.createElement("span");
      sub.className = "slot-time";
      sub.textContent = s.taken ? "已約" : showTime ? s.time : "";
      if (sub.textContent) btn.appendChild(sub);

      if (s.taken) {
        btn.classList.add("taken");
        btn.disabled = true;
      } else {
        btn.addEventListener("click", () => select(s.no));
      }
      btn.setAttribute(
        "aria-label",
        `${s.no}號 ${showTime ? s.time : ""} ${TYPE_LABEL[s.type] || ""} ${s.taken ? "已約滿" : ""}`,
      );
      return btn;
    }),
  );

  renderLegend(slots);

  // 預設選第一個「初複診皆可」的號碼，沒有才選第一個可預約的號碼
  const preferred = available.find((s) => s.type === "初複診") || available[0];
  select(preferred.no);

  return available.length;
}

function select(no) {
  selectedNo = no;
  $("slotGrid")
    .querySelectorAll(".slot")
    .forEach((b) => {
      const on = Number(b.dataset.no) === no;
      b.classList.toggle("selected", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
}

// 圖例只列出這個診次實際有出現的類型
function renderLegend(slots) {
  const legend = $("slotLegend");
  const types = new Set(slots.map((s) => s.type));
  const items = Object.keys(TYPE_LABEL)
    .filter((t) => types.has(t))
    .map((t) => [TYPE_CLASS[t], TYPE_LABEL[t]]);
  if (slots.some((s) => s.taken)) items.push(["taken", "已約滿"]);

  legend.replaceChildren(
    ...items.map(([cls, label]) => {
      const span = document.createElement("span");
      span.className = "legend-item";
      const dot = document.createElement("i");
      dot.className = `legend-dot ${cls}`;
      span.append(dot, label);
      return span;
    }),
  );
}
