// Điều phối Văn chỉ Hoàng gia: kiểm tra form, đóng dấu mộc, gửi mail nền & chạy hiệu ứng phong bì
import { sendContractMail } from "./contract-mail.js";
import {
  playEnvelopeSequence,
  cancelEnvelopeSequence,
  isEnvelopeStageOpen,
} from "./envelope.js";
import { showToastAfter } from "./toast.js";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STAMP_HOLD_MS = 650;

let isInitialized = false;
let isSubmitting = false;
let stampTimer = null;
let activeSessionId = 0;
let lastFocusedElement = null;

function getElements() {
  return {
    backdrop: document.getElementById("contractModal"),
    shell: document.getElementById("parchmentShell"),
    parchment: document.getElementById("royalParchment"),
    closeBtn: document.getElementById("closeContractBtn"),
    form: document.getElementById("contractForm"),
    honeyInput: document.querySelector('#contractForm input[name="_honey"]'),
    emailInput: document.getElementById("senderEmail"),
    wishesInput: document.getElementById("senderWishes"),
    howInput: document.getElementById("senderHow"),
    signatureInput: document.getElementById("liveSignature"),
    dateEl: document.getElementById("decreeDate"),
    sealPlaceholder: document.getElementById("sealPlaceholder"),
    royalSeal: document.getElementById("royalSeal"),
    statusStamp: document.getElementById("statusStamp"),
    statusEl: document.getElementById("decreeStatus"),
    sendBtn: document.getElementById("sendContractBtn"),
  };
}

function prefersReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function clearStampTimer() {
  if (stampTimer) {
    clearTimeout(stampTimer);
    stampTimer = null;
  }
}

function waitStampHold(ms, sessionId) {
  return new Promise((resolve) => {
    clearStampTimer();
    if (sessionId !== activeSessionId) {
      resolve(false);
      return;
    }

    stampTimer = setTimeout(() => {
      stampTimer = null;
      resolve(sessionId === activeSessionId);
    }, ms);
  });
}

function updateDecreeDate() {
  const { dateEl } = getElements();
  if (!dateEl) return;

  const formatted = new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());

  dateEl.textContent = `Wonderland, ${formatted}`;
}

function extractSignatureFromEmail(emailValue) {
  const raw = String(emailValue ?? "").trim();
  const atIndex = raw.indexOf("@");
  return atIndex === -1 ? raw : raw.slice(0, atIndex);
}

function syncSignatureFromEmail() {
  const { emailInput, signatureInput } = getElements();
  if (!signatureInput) return;

  signatureInput.value = extractSignatureFromEmail(emailInput?.value);
}

function autoResizeTextarea(textarea) {
  if (!textarea) return;
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function syncTextareaHeights() {
  const { wishesInput, howInput } = getElements();
  if (wishesInput?.value) {
    autoResizeTextarea(wishesInput);
  }
  if (howInput?.value) {
    autoResizeTextarea(howInput);
  }
}

function showStatusError(message) {
  const { statusEl } = getElements();
  if (!statusEl) return;

  statusEl.textContent = message;
  statusEl.classList.remove("hidden");
  statusEl.classList.add("status-error");
}

function clearStatus() {
  const { statusEl } = getElements();
  if (!statusEl) return;

  statusEl.textContent = "";
  statusEl.classList.remove("status-error");
  statusEl.classList.add("hidden");
}

function triggerStampAnimation() {
  const { parchment, sealPlaceholder, royalSeal, statusStamp } = getElements();

  sealPlaceholder?.classList.add("is-hidden");

  if (royalSeal) {
    royalSeal.classList.remove("is-stamping");
    royalSeal.classList.add("is-stamped");
    if (!prefersReducedMotion()) {
      void royalSeal.offsetWidth;
      royalSeal.classList.add("is-stamping");
    }
  }

  if (statusStamp) {
    statusStamp.classList.remove("is-stamping");
    statusStamp.classList.add("is-stamped");
    if (!prefersReducedMotion()) {
      void statusStamp.offsetWidth;
      statusStamp.classList.add("is-stamping");
    }
  }

  if (parchment && !prefersReducedMotion()) {
    parchment.classList.remove("stamp-shake");
    void parchment.offsetWidth;
    parchment.classList.add("stamp-shake");
  }
}

function resetContractState({ resetFields = false } = {}) {
  const els = getElements();
  clearStampTimer();
  clearStatus();

  isSubmitting = false;
  if (els.sendBtn) {
    els.sendBtn.disabled = false;
  }

  els.shell?.classList.remove("is-hidden-stage");
  els.parchment?.classList.remove("stamp-shake");
  els.royalSeal?.classList.remove("is-stamped", "is-stamping");
  els.statusStamp?.classList.remove("is-stamped", "is-stamping");
  els.sealPlaceholder?.classList.remove("is-hidden");

  if (resetFields) {
    els.form?.reset();
    if (els.wishesInput) els.wishesInput.style.height = "";
    if (els.howInput) els.howInput.style.height = "";
  }

  syncSignatureFromEmail();
}

function buildToastOptions(result) {
  if (result?.ok) return null;

  if (result?.needsActivation) {
    return {
      message: "Cần xác nhận kích hoạt FormSubmit trong hộp thư nhận mail lần đầu.",
      type: "warning",
      link: {
        href: result.mailtoHref,
        label: "Gửi tạm qua ứng dụng email",
      },
      duration: 0,
    };
  }

  const reasonText =
    result?.reason === "timeout"
      ? "Kết nối gửi nền bị quá thời gian."
      : "Chưa thể gửi tự động trong nền.";

  return {
    message: `${reasonText} Bạn có thể gửi trực tiếp qua ứng dụng email:`,
    type: "warning",
    link: {
      href: result?.mailtoHref || "mailto:shimderella@shimderella.moe",
      label: "Mở ứng dụng email",
    },
    duration: 0,
  };
}

function validateForm() {
  const { emailInput, wishesInput } = getElements();
  const emailValue = emailInput?.value.trim() ?? "";
  const wishesValue = wishesInput?.value.trim() ?? "";

  if (!emailValue || !EMAIL_PATTERN.test(emailValue)) {
    showStatusError("Vui lòng nhập địa chỉ email hợp lệ ở mục I.");
    emailInput?.focus({ preventScroll: false });
    return false;
  }

  if (!wishesValue) {
    showStatusError("Vui lòng viết điều ước của bạn ở mục II trước khi gửi.");
    wishesInput?.focus({ preventScroll: false });
    return false;
  }

  return true;
}

export function isContractModalOpen() {
  const { backdrop } = getElements();
  return Boolean(backdrop && !backdrop.classList.contains("hidden"));
}

export function openContractModal() {
  const { backdrop, emailInput } = getElements();
  if (!backdrop) return;

  lastFocusedElement =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;

  activeSessionId += 1;
  updateDecreeDate();
  resetContractState({ resetFields: false });

  backdrop.classList.remove("hidden");
  backdrop.scrollTop = 0;

  // Chờ 1 khung hình để đo chiều cao chính xác sau khi bỏ .hidden
  requestAnimationFrame(() => {
    syncTextareaHeights();
    syncSignatureFromEmail();
    emailInput?.focus({ preventScroll: true });
  });
}

export function closeContractModal({ resetFields = false } = {}) {
  const { backdrop } = getElements();
  activeSessionId += 1;
  clearStampTimer();

  if (isEnvelopeStageOpen()) {
    cancelEnvelopeSequence();
  }

  resetContractState({ resetFields });

  if (backdrop && !backdrop.classList.contains("hidden")) {
    backdrop.classList.add("hidden");
  }

  if (lastFocusedElement && lastFocusedElement.isConnected) {
    lastFocusedElement.focus({ preventScroll: true });
  }
  lastFocusedElement = null;
}

async function handleSubmit(event) {
  event.preventDefault();
  if (isSubmitting) return;

  clearStatus();
  if (!validateForm()) return;

  const els = getElements();
  const sessionId = ++activeSessionId;

  isSubmitting = true;
  if (els.sendBtn) {
    els.sendBtn.disabled = true;
  }

  // Chụp lại nội dung trước khi khóa/xóa form sau hiệu ứng
  const emailValue = els.emailInput?.value ?? "";
  syncSignatureFromEmail();

  const formData = {
    email: emailValue,
    wishes: els.wishesInput?.value ?? "",
    how: els.howInput?.value ?? "",
    signature: extractSignatureFromEmail(emailValue),
    dateText: els.dateEl?.textContent ?? "",
    honey: els.honeyInput?.value ?? "",
  };

  // Gửi email nền ngay lập tức, đồng thời chạy hiệu ứng đóng dấu -> gấp -> phong bì
  const mailPromise = sendContractMail(formData);
  triggerStampAnimation();

  const holdMs = prefersReducedMotion() ? 100 : STAMP_HOLD_MS;
  const shouldContinue = await waitStampHold(holdMs, sessionId);

  if (!shouldContinue) {
    // Người dùng đã đóng văn chỉ giữa nhịp đóng dấu; chỉ báo nếu gửi lỗi
    mailPromise.then((result) => {
      const options = buildToastOptions(result);
      if (options) {
        showToastAfter(Promise.resolve(), options);
      }
    });
    return;
  }

  const envelopePromise = playEnvelopeSequence(els.parchment);

  // Chờ phong bì bay xong; gửi thành công thì không hiện bảng thông báo
  mailPromise.then((result) => {
    const options = buildToastOptions(result);
    if (options) {
      showToastAfter(envelopePromise, options);
    }
  });

  await envelopePromise;

  // Khi phong bì kết thúc (hoặc bị đóng bằng nút ✕), thu gọn văn chỉ và xóa trắng form cũ
  if (sessionId === activeSessionId) {
    closeContractModal({ resetFields: true });
  }
}

export function initContract() {
  if (isInitialized) return;
  const {
    backdrop,
    closeBtn,
    form,
    emailInput,
    wishesInput,
    howInput,
    signatureInput,
  } = getElements();
  if (!backdrop || !form) return;

  isInitialized = true;
  updateDecreeDate();

  if (signatureInput) {
    signatureInput.readOnly = true;
    signatureInput.tabIndex = -1;
    signatureInput.setAttribute("aria-readonly", "true");
    signatureInput.addEventListener("focus", () => signatureInput.blur());
  }

  const handleEmailChange = () => {
    syncSignatureFromEmail();
    clearStatus();
  };

  syncSignatureFromEmail();

  form.addEventListener("submit", handleSubmit);

  closeBtn?.addEventListener("click", () => {
    closeContractModal();
  });

  // Đóng khi bấm nền tối ngoài tờ văn chỉ (chỉ khi không đang chạy hoạt cảnh phong bì)
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop && !isSubmitting && !isEnvelopeStageOpen()) {
      closeContractModal();
    }
  });

  // Tự mở rộng chiều cao theo dòng kẻ giấy cổ & xóa thông báo lỗi cũ khi sửa
  for (const field of [wishesInput, howInput]) {
    field?.addEventListener("input", () => {
      autoResizeTextarea(field);
      clearStatus();
    });
  }

  emailInput?.addEventListener("input", handleEmailChange);
  emailInput?.addEventListener("change", handleEmailChange);

  window.addEventListener("resize", () => {
    if (isContractModalOpen()) {
      syncTextareaHeights();
    }
  });
}