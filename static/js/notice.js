// notice.js — 進站公告 Modal（含 HTML 白名單過濾）

import * as api from "./api.js";

// 允許的簡易 HTML 白名單，避免 XSS
function safeHTML(s) {
  if (!s) return "";
  const allowed = [
    "B", "STRONG", "I", "EM", "U", "BR", "SMALL", "A",
    "P", "UL", "OL", "LI", "H4", "H5", "H6",
  ];
  const wrap = document.createElement("div");
  wrap.innerHTML = s;

  const tree = document.createTreeWalker(wrap, NodeFilter.SHOW_ELEMENT, null);
  const toStrip = [];
  while (tree.nextNode()) {
    const node = tree.currentNode;
    if (!allowed.includes(node.tagName)) {
      toStrip.push(node);
    } else {
      if (node.tagName === "A") {
        const href = node.getAttribute("href") || "";
        if (!/^(https?:|mailto:|tel:)/i.test(href)) node.removeAttribute("href");
        else {
          node.setAttribute("target", "_blank");
          node.setAttribute("rel", "noopener");
        }
      }
      // 移除所有非 href 屬性
      [...node.attributes].forEach((attr) => {
        if (!(node.tagName === "A" && attr.name === "href"))
          node.removeAttribute(attr.name);
      });
    }
  }
  toStrip.forEach((n) => n.replaceWith(...n.childNodes));
  return wrap.innerHTML;
}

export function initNotice() {
  const modal = document.getElementById("welcomeModal");
  const btnOk = document.getElementById("welcomeOk");
  const elTitle = document.getElementById("welcomeTitleText");
  const elBody = document.getElementById("welcomeBodyText");
  if (!modal || !btnOk || !elTitle || !elBody) return;

  function openModal() {
    modal.style.display = "flex";
    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");
  }
  function closeModal() {
    modal.classList.remove("show");
    modal.style.display = "none";
    modal.setAttribute("aria-hidden", "true");
  }

  async function loadNotice() {
    // 逾時防護，避免懸掛
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 8000);

    try {
      const data = await api.fetchNotice(controller.signal);

      // 後端欄位：id/version/title/message/html/once
      const id = (data?.id ?? data?.version ?? "default").toString();
      const title = (data?.title || "提醒").toString();
      const message = (data?.message || "").toString();
      const asHTML = Boolean(data?.html ?? true);
      const once = Boolean(data?.once ?? false); // 只顯示一次

      // message 為空 → 不彈出
      if (!message.trim()) {
        closeModal();
        return;
      }

      elTitle.textContent = title;
      if (asHTML) elBody.innerHTML = safeHTML(message);
      else elBody.textContent = message;

      // 只顯示一次（針對公告 id）；若更改 id/版本，會再次顯示
      const seenKey = `welcomeSeen:${id}`;
      const seen = localStorage.getItem(seenKey);

      if (!once || !seen) {
        openModal();
        btnOk.onclick = () => {
          closeModal();
          if (once) localStorage.setItem(seenKey, "1");
        };
      } else {
        closeModal();
      }
    } catch (err) {
      // 任何錯誤（逾時/網路/JSON）都不顯示，避免打擾
      console.error("loadNotice failed:", err);
      closeModal();
    } finally {
      clearTimeout(t);
    }
  }

  loadNotice();
}
