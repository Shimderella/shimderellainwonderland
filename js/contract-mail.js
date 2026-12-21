// Xử lý gửi Văn chỉ Hoàng gia nền qua FormSubmit AJAX & tạo link mailto: dự phòng
import { CONTACT_EMAIL, FORMSUBMIT_AJAX_URL, MAIL_DEFAULTS } from "./config.js";

const REQUEST_TIMEOUT_MS = 15000;

function normalizeText(value) {
  return String(value ?? "").trim();
}

export function buildMailtoHref({
  email = "",
  wishes = "",
  how = "",
  signature = "",
  dateText = "",
} = {}) {
  const cleanEmail = normalizeText(email);
  const cleanWishes = normalizeText(wishes);
  const cleanHow = normalizeText(how) || "(Not specified)";
  const cleanSignature = normalizeText(signature) || "(Unsigned)";
  const cleanDate = normalizeText(dateText);

  const subject = MAIL_DEFAULTS.subject.replace(/[\r\n]+/g, " ");
  const bodyLines = [
    "WONDERLAND IMPERIAL CITADEL — LANDLORD CONTRACT",
    "",
    `Date: ${cleanDate}`,
    `Landlord Email: ${cleanEmail}`,
    "",
    "II. Wishes:",
    cleanWishes,
    "",
    "III. How would you like it to be done?",
    cleanHow,
    "",
    `Signed by: ${cleanSignature}`,
  ];

  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join("\n"))}`;
}

/**
 * Gửi email nền qua FormSubmit AJAX. Không ném lỗi ra ngoài để luồng hiệu ứng không bị gián đoạn.
 * @returns {Promise<{
 *   ok: boolean,
 *   skipped?: boolean,
 *   needsActivation?: boolean,
 *   reason?: "timeout"|"network"|"http"|"activation"|"rejected",
 *   serverMessage?: string,
 *   mailtoHref: string
 * }>}
 */
export async function sendContractMail({
  email = "",
  wishes = "",
  how = "",
  signature = "",
  dateText = "",
  honey = "",
} = {}) {
  const cleanData = {
    email: normalizeText(email),
    wishes: normalizeText(wishes),
    how: normalizeText(how),
    signature: normalizeText(signature),
    dateText: normalizeText(dateText),
  };

  const mailtoHref = buildMailtoHref(cleanData);

  // Bẫy chống bot: nếu ô ẩn _honey bị điền thì giả lập thành công và không gửi request
  if (normalizeText(honey)) {
    return { ok: true, skipped: true, mailtoHref };
  }

  const payload = {
    _subject: MAIL_DEFAULTS.subject,
    _template: MAIL_DEFAULTS.template,
    _captcha: MAIL_DEFAULTS.captcha,
    _replyto: cleanData.email,
    _honey: "",
    "Landlord Email": cleanData.email,
    "Wishes": cleanData.wishes,
    "How would you like it to be done?": cleanData.how || "(Not specified)",
    "Signed by": cleanData.signature || "(Unsigned)",
    "Date": cleanData.dateText,
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(FORMSUBMIT_AJAX_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    const serverMessage = normalizeText(data?.message);
    const isActivationMessage = /activat|confirm|verif/i.test(serverMessage);
    const isSuccess = data?.success === true || data?.success === "true";

    if (response.ok && isSuccess) {
      return { ok: true, serverMessage, mailtoHref };
    }

    if (isActivationMessage) {
      return {
        ok: false,
        needsActivation: true,
        reason: "activation",
        serverMessage,
        mailtoHref,
      };
    }

    return {
      ok: false,
      reason: response.ok ? "rejected" : "http",
      serverMessage,
      mailtoHref,
    };
  } catch (error) {
    const isTimeout = error?.name === "AbortError";
    return {
      ok: false,
      reason: isTimeout ? "timeout" : "network",
      serverMessage: normalizeText(error?.message),
      mailtoHref,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}