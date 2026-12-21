// Điều khiển popup thông tin thường (#buildingModal) cho Library và các vùng ????
import { BUILDINGS } from "./config.js";

let lastFocusedElement = null;

function getElements() {
  return {
    backdrop: document.getElementById("buildingModal"),
    closeBtn: document.getElementById("closeModalBtn"),
    iconEl: document.getElementById("modalIcon"),
    titleEl: document.getElementById("modalTitle"),
    bodyEl: document.getElementById("modalBody"),
    actionsEl: document.getElementById("modalActions"),
  };
}

export function isBuildingModalOpen() {
  const { backdrop } = getElements();
  return Boolean(backdrop && !backdrop.classList.contains("hidden"));
}

export function openBuildingModal(buildingKey) {
  const data = BUILDINGS[buildingKey];
  if (!data) return;

  const { backdrop, closeBtn, iconEl, titleEl, bodyEl, actionsEl } = getElements();
  if (!backdrop || !iconEl || !titleEl || !bodyEl || !actionsEl) return;

  lastFocusedElement = document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;

  // Render icon (SVG nội tuyến từ config.js hoặc chữ như "????")
  if (typeof data.icon === "string" && data.icon.trim().startsWith("<svg")) {
    iconEl.innerHTML = data.icon;
  } else {
    iconEl.textContent = data.icon ?? "";
  }

  titleEl.textContent = data.title ?? "";

  // Render các đoạn nội dung
  bodyEl.replaceChildren();
  for (const item of data.paragraphs ?? []) {
    const p = document.createElement("p");
    if (item.className) {
      p.className = item.className;
    }
    p.textContent = item.text ?? "";
    bodyEl.appendChild(p);
  }

  // Render các nút hành động (nếu có)
  actionsEl.replaceChildren();
  for (const action of data.actions ?? []) {
    if (!action?.href || !action?.label) continue;
    const anchor = document.createElement("a");
    anchor.className = "modal-action-btn";
    anchor.href = action.href;
    anchor.textContent = action.label;
    if (action.external) {
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
    }
    actionsEl.appendChild(anchor);
  }

  backdrop.classList.remove("hidden");
  closeBtn?.focus({ preventScroll: true });
}

export function closeBuildingModal() {
  const { backdrop } = getElements();
  if (!backdrop || backdrop.classList.contains("hidden")) return;

  backdrop.classList.add("hidden");

  if (lastFocusedElement && lastFocusedElement.isConnected) {
    lastFocusedElement.focus({ preventScroll: true });
  }
  lastFocusedElement = null;
}

export function initModal() {
  const { backdrop, closeBtn } = getElements();
  if (!backdrop) return;

  closeBtn?.addEventListener("click", closeBuildingModal);

  // Đóng popup khi bấm ra vùng nền tối bên ngoài thẻ .modal-card
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      closeBuildingModal();
    }
  });
}