// booking.js — 預約 Modal：選班別、選醫師、輸入身分證、送出
// 對外介面：
//   initBooking()                              綁定事件（進入點呼叫一次）
//   openBookingModal(dateKey)                  月曆點日期 → 開啟預約視窗
//   openBookingModalWithPreset(date, 班別, 醫師) 門診表點醫師 → 開啟並自動預選

import * as api from "./api.js";
import { esc, isValidTWId, showToast } from "./utils.js";
import { showAlert } from "./modal.js";
import { askFirstVisitInfo } from "./firstvisit.js";
import { loadSlots, clearSlots, getSelectedSlotNo } from "./slots.js";

let idModal, pickedDatePill, idInput, idHint, btnSubmit, shiftRadios;
let pickedDateKey = null;

// 醫師查詢請求序號：只採用最新一次的結果，避免快速切換班別時舊回應蓋掉新回應
let doctorReqSeq = 0;

export function initBooking() {
  idModal = document.getElementById("idModal");
  pickedDatePill = document.getElementById("pickedDatePill");
  idInput = document.getElementById("idInput");
  idHint = document.getElementById("idHint");
  btnSubmit = document.getElementById("btnSubmit");
  shiftRadios = document.getElementById("shiftRadios");

  document.getElementById("btnCancel")?.addEventListener("click", closeBookingModal);
  btnSubmit?.addEventListener("click", onSubmit);

  idInput?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeBookingModal();
    if (e.key === "Enter") onSubmit();
  });

  // 自動轉大寫（保持游標位置）
  idInput?.addEventListener("input", (e) => {
    const cursorPos = e.target.selectionStart;
    e.target.value = e.target.value.toUpperCase();
    e.target.setSelectionRange(cursorPos, cursorPos);
  });

  // 班別切換 → 重新載入該班別醫師
  document.addEventListener("change", (e) => {
    if (!e.target?.matches?.('input[name="shift"]')) return;
    const date = document.querySelector("#bkDate")?.value || "";
    const shift = getSelectedShift();
    if (!date || !shift) {
      renderDoctors([]);
      return;
    }
    loadDoctorsFor(date, shift);
  });

  // 醫師切換 → 重新載入該醫師的號碼表
  document.addEventListener("change", (e) => {
    if (e.target?.matches?.('input[name="doctor"]')) refreshSlots();
  });
}

// 開啟預約視窗並載入班別；回傳 Promise，班別渲染完成後 resolve
export async function openBookingModal(dateKey) {
  pickedDateKey = dateKey;
  pickedDatePill.textContent = dateKey;

  // 給送出時使用的 hidden input
  const bkDateEl = document.querySelector("#bkDate");
  if (bkDateEl) bkDateEl.value = dateKey;

  // ★ 先清掉上一次殘留的班別/醫師，避免預選流程選到舊元素
  showShiftLoading();
  renderDoctors([]);

  idInput.value = "";
  idHint.textContent = "格式：英文字母1碼＋9位數字（範例 A123456789）";
  idModal.classList.add("show");
  setTimeout(() => idInput.focus(), 30);

  try {
    renderShiftOptions(await api.fetchShifts(dateKey));
  } catch (e) {
    console.error(e);
    renderShiftOptions([]);
  }
}

export function closeBookingModal() {
  idModal.classList.remove("show");
}

// 門診表點醫師按鈕 → 開啟預約視窗並自動預選日期、班別、醫師
// 流程是確定性的：等班別載入 → 選班別 → 等該班別醫師載入 → 選醫師
export async function openBookingModalWithPreset(dateKey, period, doctorName) {
  await openBookingModal(dateKey); // 班別 radio 已是本次日期的新內容

  const input = findShiftInput(period);
  if (input) input.checked = true;

  const shift = getSelectedShift();
  if (shift) {
    await loadDoctorsFor(dateKey, shift); // 直接載入，不靠 change 事件與 DOM 輪詢
    if (selectDoctor(doctorName)) await refreshSlots();
  }
  idInput.focus();
}

// ===== 內部 =====

function showShiftLoading() {
  shiftRadios.innerHTML = "";
  const span = document.createElement("span");
  span.className = "muted";
  span.textContent = "載入中…";
  shiftRadios.appendChild(span);
  btnSubmit.disabled = true;
}

function renderShiftOptions(list) {
  shiftRadios.innerHTML = "";
  if (!list?.length) {
    const span = document.createElement("span");
    span.className = "muted";
    span.textContent = "此日期未提供可預約班別";
    shiftRadios.appendChild(span);
    btnSubmit.disabled = true;
    return;
  }

  btnSubmit.disabled = false;
  let firstInput = null;

  list.forEach((label, idx) => {
    const wrapper = document.createElement("label");
    wrapper.className = "radio";
    wrapper.innerHTML = `<input type="radio" name="shift" id="shift_${idx}" value="${esc(label)}"> ${esc(label)}`;
    shiftRadios.appendChild(wrapper);
    if (idx === 0) {
      firstInput = wrapper.querySelector("input");
      firstInput.checked = true;
    }
  });

  // 預設選中後主動觸發 change，讓醫師清單自動載入
  // （預選流程隨後若改選其他班別，序號機制會讓這次的結果自動作廢）
  firstInput?.dispatchEvent(new Event("change", { bubbles: true }));
}

// 載入指定班別的醫師；只採用最新一次請求的結果
async function loadDoctorsFor(date, shift) {
  const seq = ++doctorReqSeq;
  try {
    const doctors = await api.fetchDoctors(date, shift);
    if (seq !== doctorReqSeq) return;
    renderDoctors(doctors);
    if (doctors.length) await refreshSlots(); // 預設選中第一位醫師，接著載入號碼表
  } catch (err) {
    console.error("讀取醫師失敗：", err);
    if (seq === doctorReqSeq) renderDoctors([]);
  }
}

function renderDoctors(doctors) {
  const doctorsRow = document.querySelector("#doctorsRow");
  const doctorChips = document.querySelector("#doctorChips");
  if (!doctorsRow || !doctorChips) return;

  doctorChips.innerHTML = "";
  clearSlots();

  if (!Array.isArray(doctors) || doctors.length === 0) {
    doctorsRow.hidden = true;
    if (btnSubmit) btnSubmit.disabled = true;
    return;
  }

  doctorsRow.hidden = false;
  if (btnSubmit) btnSubmit.disabled = false;

  const fs = document.createElement("fieldset");
  fs.innerHTML = `<legend>選擇醫師</legend>`;

  doctors.forEach((name, idx) => {
    const label = document.createElement("label");
    label.className = "radio";

    const input = document.createElement("input");
    input.type = "radio";
    input.name = "doctor";
    input.id = `doctor_${idx}`;
    input.value = name;
    if (idx === 0) input.checked = true;

    const span = document.createElement("span");
    span.textContent = name;

    label.append(input, span);
    fs.appendChild(label);
  });

  doctorChips.appendChild(fs);
}

const getSelectedShift = () =>
  document.querySelector('input[name="shift"]:checked')?.value ?? null;
const getSelectedDoctor = () =>
  document.querySelector('input[name="doctor"]:checked')?.value ?? null;

// 找到文字包含指定班別的 radio（不觸發 change）
function findShiftInput(periodText) {
  const inputs = shiftRadios?.querySelectorAll('input[name="shift"]') ?? [];
  for (const input of inputs) {
    const labelText = input.closest("label")?.textContent?.trim() ?? "";
    if (labelText.includes(periodText)) return input;
  }
  return null;
}

function selectDoctor(doctorName) {
  const wrap = document.getElementById("doctorChips");
  if (!wrap) return;
  const target = [...wrap.querySelectorAll("input[name='doctor']")].find(
    (el) => el.value.trim() === doctorName.trim(),
  );
  if (!target || target.checked) return false; // 找不到，或本來就是這位（號碼表已是他的）
  target.checked = true;
  return true;
}

// 依目前的日期、班別、醫師載入號碼表；沒有可預約號碼時停用送出鈕
async function refreshSlots() {
  const date = pickedDateKey || document.querySelector("#bkDate")?.value || "";
  const shift = getSelectedShift();
  const doctor = getSelectedDoctor();
  if (!date || !shift || !doctor) {
    clearSlots();
    return;
  }
  btnSubmit.disabled = true;
  const result = await loadSlots(date, shift, doctor);
  if (result === null) return; // 已被更新的請求取代
  // 自動配號模式：有醫師就能送出，名額由後端判斷
  btnSubmit.disabled = result.enabled && result.available === 0;
}

async function onSubmit() {
  if (btnSubmit.disabled) return; // 送出中或沒有可預約號碼時，Enter 也不送
  const raw = idInput.value.trim().toUpperCase();
  if (!isValidTWId(raw)) {
    idHint.textContent = "格式不正確，請輸入如 A123456789（第2碼為1或2）";
    idInput.focus();
    return;
  }

  const date = pickedDateKey || document.querySelector("#bkDate")?.value || "";
  const shift = getSelectedShift();
  const doctor = getSelectedDoctor();

  if (!date || !shift) {
    showToast("請先選擇日期與班別");
    return;
  }
  if (!doctor) {
    showToast("請先選擇醫師");
    return;
  }
  const no = getSelectedSlotNo();
  if (!document.getElementById("slotsRow")?.hidden && no === null) {
    showToast("請先選擇預約號碼");
    return;
  }

  btnSubmit.disabled = true;
  let slotsReloaded = false;
  try {
    const payload = { date, shift, doctor, pid: raw };
    if (no !== null) payload.no = no;
    let result = await api.submitReservation(payload);

    // 初診：彈出基本資料視窗，填完帶資料重送
    if (!result.ok && result.code === "first_visit") {
      const info = await askFirstVisitInfo(raw);
      if (!info) return; // 按取消 → 回到預約視窗，班別、醫師都還在
      result = await api.submitReservation({ ...payload, first_visit: info });
    }

    const { ok, message, reservation } = result;

    // 號碼被別人搶先預約：提示後重新載入號碼表，讓病人改選
    if (!ok && result.code === "slot_taken") {
      await showAlert(message, { title: "請重新選擇號碼" });
      await refreshSlots(); // 會依剩餘號碼決定送出鈕狀態
      slotsReloaded = true;
      return;
    }

    if (!ok) {
      showToast("送出失敗，請稍後再試", "error");
      await showAlert(message || "送出失敗，請稍後再試", { title: "預約失敗" });
      return;
    }

    closeBookingModal();
    showToast("預約資料送出成功!", "success");
    await showAlert(message || "預約成功！", {
      title: "完成",
      node: buildReservationDetail(reservation),
    });
  } catch (err) {
    console.error(err);
    showToast("送出失敗，請稍後再試");
  } finally {
    if (!slotsReloaded) btnSubmit.disabled = false;
  }
}

// 組預約成功明細（label 粗體綠、序號紅色放大、備註灰色小字）
function buildReservationDetail(r) {
  if (!r) return null;
  const box = document.createElement("div");
  box.className = "reserve-detail";

  const row = (label, value, cls = "") => {
    const div = document.createElement("div");
    div.className = "rd-row";

    const b = document.createElement("b");      // ← 標籤一定要是 <b>
    b.textContent = label;

    const span = document.createElement("span");
    span.textContent = value;
    if (cls) span.className = cls;               // ← 序號的 rd-no 靠這行掛上

    div.append(b, span);
    return div;
  };

  box.append(
    row("預約日期", r.date),
    row("預約班別", r.shift),
    row("預約醫師", r.doctor),
    row("預約序號", r.no, "rd-no"),              // ← 第三個參數不能少
  );
  if (r.time) box.insertBefore(row("預約時間", r.time), box.lastChild);

  if (r.note) {
    const p = document.createElement("p");
    p.className = "rd-note";
    p.textContent = r.note;
    box.appendChild(p);
  }
  return box;
}