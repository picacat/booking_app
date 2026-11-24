// modal.js — 可重用的同步提示視窗（需要使用者按「確定」）

export function showAlert(message, { title = "提示", allowEscape = true, node = null } = {}) {
  const wrap = document.getElementById("alertModal");
  const msg = document.getElementById("alertMsg");
  const ok = document.getElementById("alertOk");
  const hdr = document.getElementById("alertTitle");
  if (!wrap || !msg || !ok || !hdr) return Promise.resolve();

  hdr.textContent = title;
  // 一律以純文字顯示（後端錯誤訊息可能夾帶使用者輸入，不可信任）
  msg.textContent = message ?? "";
  if (node) msg.appendChild(node); 

  return new Promise((resolve) => {
    const close = () => {
      wrap.classList.remove("show");
      document.removeEventListener("keydown", onKey);
      resolve();
    };
    const onKey = (e) => {
      if (e.key === "Enter" || (allowEscape && e.key === "Escape")) close();
    };

    ok.addEventListener("click", close, { once: true });
    document.addEventListener("keydown", onKey);
    wrap.classList.add("show");
    ok.focus(); // 可及性：打開後聚焦確定鍵
  });
}
