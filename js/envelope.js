// Điều khiển chuỗi hiệu ứng: gấp đôi văn chỉ 3D -> cho vào phong bì -> đóng dấu sáp -> bay sang phải

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const TIMING = {
  foldDuration: 980,
  stageSwapFade: 380,
  beforeLetterShow: 140,
  beforeLetterInsert: 420,
  beforeFlapClose: 640,
  flapMidpointSwap: 280,
  beforeWaxStamp: 340,
  waxImpactShake: 160,
  afterWaxHold: 700,
  flyAwayDuration: 880,
  envelopeFadeOut: 360,
  reducedHold: 450,
  reducedFade: 120,
};

let activeRunId = 0;
let activeResolve = null;
const activeWaiters = new Set();
let isInitialized = false;

function getElements() {
  return {
    foldStage: document.getElementById("foldStage"),
    envelopeStage: document.getElementById("envelopeStage"),
    closeBtn: document.getElementById("envCloseTopBtn"),
    envelope: document.getElementById("royalEnvelope"),
    letter: document.getElementById("envLetter"),
    flap: document.getElementById("envFlap"),
    waxSeal: document.getElementById("envWaxSeal"),
  };
}

function prefersReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function nextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function wait(ms, runId) {
  return new Promise((resolve) => {
    if (runId !== activeRunId) {
      resolve(false);
      return;
    }

    const waiter = {
      timer: null,
      resolve(ok) {
        activeWaiters.delete(waiter);
        clearTimeout(waiter.timer);
        resolve(ok);
      },
    };

    waiter.timer = setTimeout(() => {
      waiter.resolve(runId === activeRunId);
    }, ms);

    activeWaiters.add(waiter);
  });
}

function clearAllWaiters() {
  for (const waiter of Array.from(activeWaiters)) {
    waiter.resolve(false);
  }
}

function resetFoldStage(foldStage) {
  if (!foldStage) return;
  foldStage.classList.remove("is-fading-out");
  foldStage.classList.add("hidden");
  foldStage.replaceChildren();
}

function resetEnvelopeStage(els) {
  const { envelopeStage, envelope, letter, flap, waxSeal } = els;

  envelopeStage?.classList.remove("is-visible", "is-fading-out");
  envelopeStage?.classList.add("hidden");

  envelope?.classList.remove("is-flap-closing", "is-wax-shaking", "is-flying-away");
  letter?.classList.remove("is-letter-shown", "is-letter-inserted");
  flap?.classList.remove("is-flap-front");
  waxSeal?.classList.remove("is-wax-stamped");
}

function cloneParchmentForHalf(parchmentEl, width, height, suffix) {
  const clone = parchmentEl.cloneNode(true);
  clone.classList.add("is-fold-clone");
  clone.style.width = `${width}px`;
  clone.style.height = `${height}px`;
  clone.setAttribute("aria-hidden", "true");

  // Thay thế input/textarea bằng khối chữ tĩnh giữ nguyên chiều cao đã nhập thực tế
  const origFields = parchmentEl.querySelectorAll("input:not(.hp-field), textarea");
  const cloneFields = clone.querySelectorAll("input:not(.hp-field), textarea");

  origFields.forEach((origEl, index) => {
    const cloneEl = cloneFields[index];
    if (!cloneEl) return;

    const staticEl = document.createElement("div");
    staticEl.className = `${cloneEl.className} fold-field-text`;

    const value = origEl.value ?? "";
    const hasValue = value.trim().length > 0;
    staticEl.textContent = hasValue ? value : origEl.placeholder || "";
    if (!hasValue) {
      staticEl.classList.add("is-placeholder");
    }

    const fieldRect = origEl.getBoundingClientRect();
    if (fieldRect.height > 0) {
      staticEl.style.height = `${fieldRect.height}px`;
    }

    cloneEl.replaceWith(staticEl);
  });

  // Đổi tên ID của hai đường cung dấu mộc để SVG textPath hoạt động mà không trùng ID trong DOM
  const svgArcMap = {
    sealTopArc: `sealTopArc-${suffix}`,
    sealBotArc: `sealBotArc-${suffix}`,
  };

  for (const [oldId, newId] of Object.entries(svgArcMap)) {
    const pathEl = clone.querySelector(`#${oldId}`);
    if (pathEl) {
      pathEl.setAttribute("id", newId);
    }
    const textPathEls = clone.querySelectorAll(`textPath[href="#${oldId}"]`);
    textPathEls.forEach((tp) => tp.setAttribute("href", `#${newId}`));
  }

  // Xóa toàn bộ ID còn lại và vô hiệu hóa tương tác trên bản clone
  clone.removeAttribute("id");
  clone.querySelectorAll("[id]").forEach((el) => {
    if (el.id === svgArcMap.sealTopArc || el.id === svgArcMap.sealBotArc) return;
    el.removeAttribute("id");
  });
  clone.querySelectorAll("button, input, textarea, select, a").forEach((el) => {
    el.setAttribute("tabindex", "-1");
  });

  return clone;
}

function buildFoldScene(parchmentEl) {
  const rect = parchmentEl.getBoundingClientRect();
  const width = Math.max(rect.width, 280);
  const height = Math.max(rect.height, 360);

  const availW = Math.max(window.innerWidth - 32, 240);
  const availH = Math.max(window.innerHeight - 32, 240);
  const fitScale = Math.min(1, availW / width, availH / height);

  const scaler = document.createElement("div");
  scaler.className = "fold-scaler";
  scaler.style.transform = `scale(${fitScale})`;

  const packet = document.createElement("div");
  packet.className = "fold-packet";
  packet.style.width = `${width}px`;
  packet.style.height = `${height}px`;

  // Nửa dưới đứng yên
  const bottomHalf = document.createElement("div");
  bottomHalf.className = "fold-bottom-half";

  const bottomInner = document.createElement("div");
  bottomInner.className = "fold-bottom-inner";
  bottomInner.appendChild(cloneParchmentForHalf(parchmentEl, width, height, "bot"));

  const bottomShadow = document.createElement("div");
  bottomShadow.className = "fold-bottom-shadow";
  bottomHalf.append(bottomInner, bottomShadow);

  // Đường nếp gấp ngang ở chính giữa
  const seamLine = document.createElement("div");
  seamLine.className = "fold-seam-line";

  // Nửa trên gập úp xuống che kín nửa dưới
  const topFlap = document.createElement("div");
  topFlap.className = "fold-top-flap";

  const frontFace = document.createElement("div");
  frontFace.className = "fold-face-front";
  const topInner = document.createElement("div");
  topInner.className = "fold-top-inner";
  topInner.appendChild(cloneParchmentForHalf(parchmentEl, width, height, "top"));
  frontFace.appendChild(topInner);

  const backFace = document.createElement("div");
  backFace.className = "fold-face-back";
  const backGrain = document.createElement("div");
  backGrain.className = "fold-back-grain";
  const backEmblem = document.createElement("div");
  backEmblem.className = "fold-back-emblem";
  backEmblem.innerHTML = '<span class="back-crown" aria-hidden="true">♛</span><span>ROYAL DECREE</span>';
  backFace.append(backGrain, backEmblem);

  topFlap.append(frontFace, backFace);
  packet.append(bottomHalf, seamLine, topFlap);
  scaler.appendChild(packet);

  return { scaler, packet, fitScale };
}

export function isEnvelopeStageOpen() {
  const { foldStage, envelopeStage } = getElements();
  const foldOpen = Boolean(foldStage && !foldStage.classList.contains("hidden"));
  const envOpen = Boolean(envelopeStage && !envelopeStage.classList.contains("hidden"));
  return foldOpen || envOpen;
}

export function cancelEnvelopeSequence() {
  activeRunId += 1;
  clearAllWaiters();

  const els = getElements();
  resetFoldStage(els.foldStage);
  resetEnvelopeStage(els);

  if (activeResolve) {
    const finish = activeResolve;
    activeResolve = null;
    finish({ completed: false, cancelled: true });
  }
}

/**
 * Chạy chuỗi hiệu ứng gấp đôi Văn chỉ -> cho vào phong bì -> đóng dấu sáp -> bay sang phải.
 * Luôn trả về Promise resolve (dù hoàn tất hay bị hủy) để đồng bộ thông báo gửi email nền.
 * @param {HTMLElement} parchmentEl - Phần tử #royalParchment đang hiển thị
 * @returns {Promise<{ completed: boolean, cancelled: boolean }>}
 */
export function playEnvelopeSequence(parchmentEl) {
  // Nếu có chuỗi cũ đang chạy dở, dọn dẹp và resolve trước khi mở lượt mới
  if (activeResolve) {
    cancelEnvelopeSequence();
  }

  const els = getElements();
  const { foldStage, envelopeStage, envelope, letter, flap, waxSeal } = els;
  if (!foldStage || !envelopeStage || !envelope || !letter || !flap || !waxSeal) {
    return Promise.resolve({ completed: false, cancelled: true });
  }

  const runId = ++activeRunId;
  const shellEl = parchmentEl?.closest("#parchmentShell") ?? null;

  return new Promise((resolve) => {
    activeResolve = resolve;

    const finishRun = (result) => {
      if (runId !== activeRunId) return;
      activeResolve = null;
      resolve(result);
    };

    const run = async () => {
      resetFoldStage(foldStage);
      resetEnvelopeStage(els);

      // Chế độ giảm chuyển động: hiển thị nhanh phong bì đã niêm phong rồi thu gọn
      if (prefersReducedMotion()) {
        shellEl?.classList.add("is-hidden-stage");
        letter.classList.add("is-letter-inserted");
        envelope.classList.add("is-flap-closing");
        flap.classList.add("is-flap-front");
        waxSeal.classList.add("is-wax-stamped");

        envelopeStage.classList.remove("hidden");
        await nextFrame();
        if (runId !== activeRunId) return;
        envelopeStage.classList.add("is-visible");

        if (!(await wait(TIMING.reducedHold, runId))) return;

        envelope.classList.add("is-flying-away");
        envelopeStage.classList.add("is-fading-out");
        if (!(await wait(TIMING.reducedFade, runId))) return;

        resetEnvelopeStage(els);
        finishRun({ completed: true, cancelled: false });
        return;
      }

      // Bước 1: Dựng sân khấu gấp đôi 3D từ nội dung thực tế trên tờ văn chỉ
      if (parchmentEl) {
        const { scaler, packet, fitScale } = buildFoldScene(parchmentEl);
        foldStage.appendChild(scaler);
        foldStage.classList.remove("hidden");
        shellEl?.classList.add("is-hidden-stage");

        await nextFrame();
        if (runId !== activeRunId) return;
        packet.classList.add("is-folded");

        if (!(await wait(TIMING.foldDuration, runId))) return;

        // Thu nhỏ tờ giấy đã gập và mở dần sân khấu phong bì
        scaler.style.transform = `scale(${(fitScale * 0.48).toFixed(3)}) translateY(16px)`;
        scaler.style.opacity = "0";
        foldStage.classList.add("is-fading-out");
      } else {
        shellEl?.classList.add("is-hidden-stage");
      }

      // Bước 2: Hiện phong bì mở nắp
      envelopeStage.classList.remove("hidden");
      await nextFrame();
      if (runId !== activeRunId) return;
      envelopeStage.classList.add("is-visible");

      if (!(await wait(TIMING.stageSwapFade, runId))) return;
      resetFoldStage(foldStage);

      // Bước 3: Lá thư trồi lên rồi trượt gọn vào bên trong túi phong bì
      if (!(await wait(TIMING.beforeLetterShow, runId))) return;
      letter.classList.add("is-letter-shown");

      if (!(await wait(TIMING.beforeLetterInsert, runId))) return;
      letter.classList.add("is-letter-inserted");

      // Bước 4: Gập nắp tam giác xuống và đổi lớp mặt trước khi nắp đi qua góc 90°
      if (!(await wait(TIMING.beforeFlapClose, runId))) return;
      envelope.classList.add("is-flap-closing");

      if (!(await wait(TIMING.flapMidpointSwap, runId))) return;
      flap.classList.add("is-flap-front");

      // Bước 5: Đóng dấu sáp đỏ hoàng gia & tạo chấn động nhẹ
      if (!(await wait(TIMING.beforeWaxStamp, runId))) return;
      waxSeal.classList.add("is-wax-stamped");

      if (!(await wait(TIMING.waxImpactShake, runId))) return;
      envelope.classList.add("is-wax-shaking");

      // Bước 6: Giữ nhịp ngắn để thấy rõ con dấu sáp rồi phong bì phóng vút sang phải
      if (!(await wait(TIMING.afterWaxHold, runId))) return;
      envelope.classList.remove("is-wax-shaking");
      envelope.classList.add("is-flying-away");

      if (!(await wait(TIMING.flyAwayDuration, runId))) return;
      envelopeStage.classList.add("is-fading-out");

      if (!(await wait(TIMING.envelopeFadeOut, runId))) return;
      resetEnvelopeStage(els);
      finishRun({ completed: true, cancelled: false });
    };

    run();
  });
}

export function initEnvelope() {
  if (isInitialized) return;
  const { closeBtn } = getElements();
  if (!closeBtn) return;

  isInitialized = true;
  closeBtn.addEventListener("click", () => {
    cancelEnvelopeSequence();
  });
}