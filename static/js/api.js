// api.js — 所有後端呼叫都集中在這裡；其他模組不直接使用 fetch

export const API_BASE =
  localStorage.getItem("API_BASE") || window.location.origin;

// 共用 GET：帶 no-store 與 cache-busting，回傳 { status, ok, data }
// data 解析失敗時為 fallback（預設 null），不丟例外
async function getJSON(path, params = {}, fallback = null) {
  const q = new URLSearchParams({ ...params, _: Date.now() });
  const res = await fetch(`${API_BASE}${path}?${q}`, { cache: "no-store" });
  let data = fallback;
  try {
    data = await res.json();
  } catch {
    /* keep fallback */
  }
  return { status: res.status, ok: res.ok, data };
}

// ===== 各端點 =====

// 可預約日期 → Set<"YYYY-MM-DD">
export async function fetchAvailableDates() {
  const { ok, data } = await getJSON("/api/v1/available", {}, []);
  if (!ok) throw new Error("available failed");
  const list = Array.isArray(data) ? data : data?.dates || [];
  return new Set(list);
}

// 指定日期的班別 → ["早班", ...]
export async function fetchShifts(dateKey) {
  const { ok, data } = await getJSON("/api/v1/shifts", { date: dateKey }, []);
  if (!ok) throw new Error("shifts failed");
  return Array.isArray(data) ? data : data?.shifts || [];
}

// 指定日期＋班別的醫師 → ["張三", ...]
export async function fetchDoctors(dateKey, shift) {
  const { ok, data } = await getJSON(
    "/api/v1/shifts/doctors",
    { date: dateKey, shift },
    [],
  );
  if (!ok) throw new Error("doctors failed");
  return Array.isArray(data) ? data : data?.doctors || [];
}

// 送出預約 → 成功 { ok, message, reservation }；失敗 { ok, code, message }
export async function submitReservation(payload) {
  const res = await fetch(`${API_BASE}/api/v1/records?_=${Date.now()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let code = null;
    let message = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      if (j?.detail?.code) {
        code = j.detail.code;            // 例如 "first_visit"
        message = j.detail.message;
      } else if (typeof j?.detail === "string") {
        message = j.detail;
      } else if (Array.isArray(j?.detail) && j.detail[0]?.msg) {
        message = j.detail[0].msg;
      }
    } catch {
        /* 保留預設訊息 */
    }
    return { ok: false, code, message };
  }

  let data = {};
  try {
    data = await res.json();
  } catch { /* 保持空物件 */ }
  return {
    ok: true,
    message: data.message || "預約成功！",
    reservation: data.reservation || null,
  };
}

// 查詢某身分證的預約 → { status, ok, data }
export function fetchBookings(pid) {
  return getJSON("/api/v1/booking", { pid });
}

// 取消預約（需附身分證，後端會驗證預約歸屬）
export async function cancelBooking(id, pid) {
  const res = await fetch(
    `${API_BASE}/api/v1/booking/${encodeURIComponent(id)}?pid=${encodeURIComponent(pid)}`,
    { method: "DELETE" },
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

// 診所資訊
export async function fetchClinic() {
  const { ok, data } = await getJSON("/api/v1/clinic", {}, {});
  if (!ok) throw new Error("clinic failed");
  return data ?? {};
}

// 公告（可帶 AbortSignal 做逾時防護）
export async function fetchNotice(signal) {
  const res = await fetch(`${API_BASE}/api/v1/notice?_=${Date.now()}`, {
    cache: "no-store",
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  try {
    return await res.json();
  } catch {
    return {};
  }
}

// 看診進度
export async function fetchProgress() {
  const res = await fetch(`${API_BASE}/api/v1/progress_summary`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

// 醫師門診表 → rows
export async function fetchRoster(year, month) {
  const q = new URLSearchParams({ year, month });
  const res = await fetch(`${API_BASE}/api/v1/roster?${q}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json(); // 期望 { rows: [...] }
  return data?.rows ?? [];
}

// 號碼表 → { enabled, showTime, slots: [{ no, time, type, taken }] }
// enabled 為 false 時是自動配號模式（系統設定「月顯示版本顯示時間表」不是 Y）
export async function fetchSlots(dateKey, shift, doctor) {
  const { ok, data } = await getJSON("/api/v1/shifts/slots", {
    date: dateKey,
    shift,
    doctor,
  });
  if (!ok) throw new Error("slots failed");
  return {
    enabled: !!data?.enabled,
    showTime: !!data?.show_time,
    slots: data?.slots ?? [],
  };
}
