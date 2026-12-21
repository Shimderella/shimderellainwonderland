// Xử lý gửi Văn chỉ Hoàng gia thẳng vào Gmail qua Google Apps Script Web App
import { CONTACT_EMAIL, MAIL_ENDPOINT_URL, MAIL_DEFAULTS } from "./config.js";

const REQUEST_TIMEOUT_MS = 25000;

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

  if (normalizeText(honey)) {
    return { ok: true, skipped: true, mailtoHref };
  }

  if (!MAIL_ENDPOINT_URL || !MAIL_ENDPOINT_URL.startsWith("https://")) {
    console.warn("[contract-mail] Chưa cấu hình MAIL_ENDPOINT_URL hợp lệ trong js/config.js");
    return {
      ok: false,
      reason: "rejected",
      serverMessage: "Chưa cấu hình URL Web App.",
      mailtoHref,
    };
  }

  const payload = {
    subject: MAIL_DEFAULTS.subject,
    email: cleanData.email,
    wishes: cleanData.wishes,
    how: cleanData.how,
    signature: cleanData.signature,
    dateText: cleanData.dateText,
    honey: normalizeText(honey),
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    // Dùng text/plain để tránh bước hỏi trước CORS OPTIONS (Apps Script không xử lý OPTIONS)
    const response = await fetch(MAIL_ENDPOINT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let data = {};
    try {
      data = JSON.parse(rawText);
    } catch {
      console.warn("[contract-mail] Phản hồi không phải JSON:", {
        status: response.status,
        preview: rawText.slice(0, 200),
      });
    }

    if (response.ok && data?.ok === true) {
      return { ok: true, mailtoHref };
    }

    console.warn("[contract-mail] Gửi mail thất bại:", {
      status: response.status,
      data,
    });

    return {
      ok: false,
      reason: response.ok ? "rejected" : "http",
      serverMessage: normalizeText(data?.message),
      mailtoHref,
    };
  } catch (error) {
    const isTimeout = error?.name === "AbortError";
    console.warn("[contract-mail] Lỗi kết nối:", {
      reason: isTimeout ? "timeout" : "network",
      error,
    });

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