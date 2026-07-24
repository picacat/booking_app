// calendar.js — 月曆：渲染、可預約日期標示、月份切換動畫與觸控手勢

import { fetchAvailableDates } from "./api.js";
import { fmt, pad, sameDate, showToast } from "./utils.js";
import { openBookingModal } from "./booking.js";

const today = new Date();
const todayStart = new Date(
  today.getFullYear(),
  today.getMonth(),
  today.getDate(),
);
const minMonth = new Date(today.getFullYear(), today.getMonth(), 1);

let ymEl, todaySubEl, viewport, gridA, gridB, prevBtn, nextBtn;
let view = new Date();
let active = "A"; // 目前顯示哪張 grid
let availableSet = null; // Set<string> 快取

export function initCalendar() {
  ymEl = document.getElementById("ym");
  todaySubEl = document.getElementById("todaySub");
  viewport = document.getElementById("viewport");
  gridA = document.getElementById("gridA");
  gridB = document.getElementById("gridB");
  prevBtn = document.getElementById("prevBtn");
  nextBtn = document.getElementById("nextBtn");

  prevBtn.addEventListener("click", goPrev);
  nextBtn.addEventListener("click", goNext);
  bindSwipe();

  initialRender();
}

// ===== 資料 =====

async function getAvailableSet() {
  if (!availableSet) {
    try {
      availableSet = await fetchAvailableDates();
    } catch (err) {
      console.error("loadAllAvailable failed:", err);
      availableSet = new Set();
    }
  }
  return availableSet;
}

// ===== 渲染 =====

function monthMatrix(y, m) {
  const first = new Date(y, m, 1);
  const last = new Date(y, m + 1, 0);
  const startOffset = first.getDay();
  const totalCells = startOffset + last.getDate();
  const rows = Math.ceil(totalCells / 7);
  return { first, last, startOffset, rows, total: rows * 7 };
}

async function fillGrid(el, y, m) {
  el.innerHTML = "";
  const { last, startOffset, total } = monthMatrix(y, m);
  const availSet = await getAvailableSet();

  for (let i = 0; i < total; i++) {
    const cell = document.createElement("div");
    cell.className = "cell";
    const dayNum = i - startOffset + 1;
    if (dayNum < 1 || dayNum > last.getDate()) {
      const d = new Date(y, m, dayNum);
      cell.classList.add("muted");
      cell.innerHTML = `<span class="num">${d.getDate()}</span>`;
    } else {
      const d = new Date(y, m, dayNum);
      const key = fmt(d);
      if (d <= todayStart) {
        cell.classList.add("past");
      } else if (!availSet.has(key)) {
        cell.classList.add("unavail");
      } else {
        cell.classList.add("btn");
        cell.addEventListener("click", () => openBookingModal(key));
      }
      if (sameDate(d, today)) cell.classList.add("today");
      cell.innerHTML = `<span class="num">${dayNum}</span>`;
    }
    el.appendChild(cell);
  }
}

function updateHeader() {
  ymEl.textContent = `${view.getFullYear()} 年 ${view.getMonth() + 1} 月`;
  todaySubEl.textContent = `今天：${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  // 本月時停用「上一月」
  const isMinMonth =
    view.getFullYear() === minMonth.getFullYear() &&
    view.getMonth() === minMonth.getMonth();
  prevBtn.disabled = isMinMonth;
  prevBtn.style.opacity = isMinMonth ? "0.4" : "1";
  prevBtn.style.cursor = isMinMonth ? "not-allowed" : "pointer";
}

async function initialRender() {
  await fillGrid(gridA, view.getFullYear(), view.getMonth());
  gridA.style.transform = "translateX(0)";
  gridA.style.opacity = "1";
  gridB.style.transform = "translateX(100%)";
  gridB.style.opacity = "0";
  active = "A";
  updateHeader();
}

// ===== 月份切換動畫 =====

async function slideTo(targetMonth, dir) {
  const curr = active === "A" ? gridA : gridB;
  const next = active === "A" ? gridB : gridA;

  await fillGrid(next, targetMonth.getFullYear(), targetMonth.getMonth());
  curr.classList.remove("anim");
  next.classList.remove("anim");
  next.style.transform = `translateX(${dir === "left" ? "100%" : "-100%"})`;
  next.style.opacity = "0";
  void next.offsetWidth; // 強制回流
  curr.classList.add("anim");
  next.classList.add("anim");

  requestAnimationFrame(() => {
    curr.style.transform = `translateX(${dir === "left" ? "-100%" : "100%"})`;
    curr.style.opacity = "0.25";
    next.style.transform = "translateX(0)";
    next.style.opacity = "1";
  });

  const onEnd = () => {
    curr.removeEventListener("transitionend", onEnd);
    active = active === "A" ? "B" : "A";
    const off = active === "A" ? gridB : gridA;
    off.classList.remove("anim");
    off.style.transform = "translateX(100%)";
    off.style.opacity = "0";
    view = targetMonth;
    updateHeader();
  };
  curr.addEventListener("transitionend", onEnd);
}

async function goPrev() {
  const prev = new Date(view.getFullYear(), view.getMonth() - 1, 1);
  if (prev < minMonth) {
    showToast("最早只能到本月");
    return;
  }
  await slideTo(prev, "right");
}

async function goNext() {
  const nxt = new Date(view.getFullYear(), view.getMonth() + 1, 1);
  await slideTo(nxt, "left");
}

function bindSwipe() {
  let sx = 0;
  const threshold = 50;
  viewport.addEventListener("touchstart", (e) => {
    sx = e.changedTouches[0].clientX;
  });
  viewport.addEventListener("touchend", async (e) => {
    const diff = e.changedTouches[0].clientX - sx;
    if (Math.abs(diff) <= threshold) return;
    if (diff < 0) await goNext();
    else await goPrev();
  });
}
