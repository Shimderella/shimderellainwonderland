// Quản lý thông báo nhỏ (#mailToast) & đồng bộ chờ hiệu ứng phong bì bay xong

const HIDE_TRANSITION_MS = 300;
const DEFAULT_DURATION_MS = 6500;

let hideTimer = null;
let autoDismissTimer = null;
let activeToken = 0;
let pendingToastId = 0;

function getToastEl() {
  return document.getElementById("mailToast");
}

function clearTimers() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (autoDismissTimer) {
    clearTimeout(autoDismissTimer);
    autoDismissTimer = null;
  }
}

export function hideToast({ cancelPending = false } = {}) {
  const toastEl = getToastEl();
  clearTimers();

  if (cancelPending) {
    activeToken += 1;
    pendingToastId += 1;
  }

  if (!toastEl) return;

  const token = activeToken;
  toastEl.classList.remove("is-shown");

  hideTimer = setTimeout(() => {
    hideTimer = null;
    if (token !== activeToken) return;
    toastEl.classList.add("hidden");
  }, HIDE_TRANSITION_MS);
}

/**
 * Hiển thị thông báo #mailToast.
 * @param {object} options
 * @param {string} options.message - Nội dung thông báo
 * @param {"info"|"success"|"warning"} [options.type="info"] - Kiểu màu viền/chữ
 * @param {{ href: string, label: string, external?: boolean }|null} [options.link=null] - Link dự phòng (ví dụ mailto:)
 * @param {number} [options.duration=6500] - Thời gian tự ẩn (ms); đặt 0 để giữ tới khi tự đóng
 */
export function showToast({
  message,
  type = "info",
  link = null,
  duration = DEFAULT_DURATION_MS,
} = {}) {
  const toastEl = getToastEl();
  if (!toastEl || !message) return;

  activeToken += 1;
  pendingToastId += 1;
  const token = activeToken;
  clearTimers();

  toastEl.classList.remove("toast-success", "toast-warning", "is-shown");
  if (type === "success") {
    toastEl.classList.add("toast-success");
  } else if (type === "warning") {
    toastEl.classList.add("toast-warning");
  }

  toastEl.replaceChildren();

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "mail-toast-close";
  closeBtn.setAttribute("aria-label", "Đóng thông báo");
  closeBtn.textContent = "✕";
  closeBtn.addEventListener("click", () => hideToast({ cancelPending: true }));

  const textNode = document.createElement("div");
  textNode.textContent = message;

  toastEl.append(closeBtn, textNode);

  if (link?.href && link?.label) {
    const anchor = document.createElement("a");
    anchor.className = "mail-toast-link";
    anchor.href = link.href;
    anchor.textContent = link.label;
    if (link.external) {
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
    }
    toastEl.appendChild(anchor);
  }

  toastEl.classList.remove("hidden");
  // Ép reflow để transition trượt lên luôn chạy mượt khi đổi thông báo liên tiếp
  void toastEl.offsetWidth;
  toastEl.classList.add("is-shown");

  if (duration > 0) {
    autoDismissTimer = setTimeout(() => {
      autoDismissTimer = null;
      if (token !== activeToken) return;
      hideToast();
    }, duration);
  }
}

/**
 * Chờ gatePromise (thường là promise báo phong bì đã bay xong) hoàn tất rồi mới bật thông báo.
 * Không hủy hàng chờ nếu thông báo cũ chỉ tự ẩn; chỉ bỏ qua nếu có thông báo mới hoặc bấm đóng.
 * @param {Promise<unknown>} gatePromise
 * @param {object} toastOptions
 */
export async function showToastAfter(gatePromise, toastOptions) {
  const scheduledToken = activeToken;
  const scheduledPendingId = ++pendingToastId;

  try {
    await gatePromise;
  } catch {
    // Dù hiệu ứng bị gián đoạn vẫn giữ luồng thông báo kết quả gửi email
  }

  if (scheduledToken !== activeToken || scheduledPendingId !== pendingToastId) {
    return;
  }
  showToast(toastOptions);
}