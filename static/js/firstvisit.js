// firstvisit.js — 初診基本資料視窗
// askFirstVisitInfo(pid)：填好回傳 { name, birthday, phone }，按取消回傳 null

// 民國年月日 → "YYYY-MM-DD"；接受 650315、0650315、65/3/15、65.3.15
function parseRocDate(s) {
  const t = (s || "").trim();
  const m =
    /^(\d{2,3})(\d{2})(\d{2})$/.exec(t) ||
    /^(\d{2,3})[\/.\-](\d{1,2})[\/.\-](\d{1,2})$/.exec(t);
  if (!m) return null;

  const y = Number(m[1]) + 1911;
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  // 擋掉 2/30 這類不存在的日期與未來日期
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  if (dt > new Date()) return null;

  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function askFirstVisitInfo(pid) {
  const modal = document.getElementById("firstVisitModal");
  const nameEl = document.getElementById("fvName");
  const birthEl = document.getElementById("fvBirthday");
  const phoneEl = document.getElementById("fvPhone");
  const hint = document.getElementById("fvHint");
  const okBtn = document.getElementById("fvOk");
  const cancelBtn = document.getElementById("fvCancel");

  document.getElementById("fvPid").textContent = pid;
  nameEl.value = "";
  birthEl.value = "";
  phoneEl.value = "";
  hint.textContent = "";
  modal.classList.add("show");
  setTimeout(() => nameEl.focus(), 30);

  return new Promise((resolve) => {
    const fail = (msg, el) => {
      hint.textContent = msg;
      el.focus();
    };

    const onOk = () => {
      const name = nameEl.value.trim();
      const birthday = parseRocDate(birthEl.value);
      const phone = phoneEl.value.replace(/[\s-]/g, "");

      if (!name) return fail("請輸入姓名", nameEl);
      if (!birthday) return fail("生日格式不正確，請輸入民國年月日，例如 650315", birthEl);
      if (!/^\d{8,10}$/.test(phone)) return fail("請輸入正確的聯絡電話", phoneEl);

      close({ name, birthday, phone });
    };

    const onCancel = () => close(null);

    const onKey = (e) => {
      // 注音／倉頡等輸入法組字中的 Enter 是「選字」，不是「送出」
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Enter") onOk();
      if (e.key === "Escape") onCancel();
    };

    function close(result) {
      modal.classList.remove("show");
      okBtn.removeEventListener("click", onOk);
      cancelBtn.removeEventListener("click", onCancel);
      modal.removeEventListener("keydown", onKey);
      resolve(result);
    }

    okBtn.addEventListener("click", onOk);
    cancelBtn.addEventListener("click", onCancel);
    modal.addEventListener("keydown", onKey);
  });
}
