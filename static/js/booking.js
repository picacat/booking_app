// booking.js — 預約 Modal：選班別、選醫師、輸入身分證、送出
// 對外介面：
//   initBooking()                              綁定事件（進入點呼叫一次）
//   openBookingModal(dateKey)                  月曆點日期 → 開啟預約視窗
//   openBookingModalWithPreset(date, 班別, 醫師) 門診表點醫師 → 開啟並自動預選

import * as api from "./api.js";
import { esc, isValidTWId, showToast } from "./utils.js";
import { showAlert } from "./modal.js";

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
    selectDoctor(doctorName);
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
    if (seq === doctorReqSeq) renderDoctors(doctors);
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
  if (target) target.checked = true;
}

async function onSubmit() {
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

  btnSubmit.disabled = true;
  try {
    const { ok, message } = await api.submitReservation({
      date,
      shift,
      doctor,
      pid: raw,
    });

    if (!ok) {
      showToast("送出失敗，請稍後再試", "error");
      await showAlert(message || "送出失敗，請稍後再試", { title: "預約失敗" });
      return;
    }

    closeBookingModal();
    showToast("預約資料送出成功!", "success");
    await showAlert(message || "預約成功！", { title: "完成" });
  } catch (err) {
    console.error(err);
    showToast("送出失敗，請稍後再試");
  } finally {
    btnSubmit.disabled = false;
  }
}
