// Điều phối animation loading: bao thư nghiêng 30° -> đợi load xong -> xoay thẳng
// -> mở nắp -> profile nhỏ bay ra -> phóng to 0.5s -> đóng mộc Logo

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const TIMING = {
  straightenMs: 620,
  sealBreakMs: 180,
  flapMidpointSwapMs: 240,
  flapOpenTotalMs: 620,
  flyOutMs: 640,
  expandMs: 500, // Đúng 0.5s phóng to về kích thước hiện tại
  stampImpactDelayMs: 260, // Nhịp rung thẻ khớp mốc 65% của animation đóng mộc (440ms)
  stampCleanupMs: 520,
};

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function prefersReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function waitForElement(selector, timeoutMs = 6000) {
  const existing = document.querySelector(selector);
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const found = document.querySelector(selector);
      if (found) {
        clearTimeout(timer);
        observer.disconnect();
        resolve(found);
      }
    });

    const timer = setTimeout(() => {
      observer.disconnect();
      resolve(document.querySelector(selector));
    }, timeoutMs);

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  });
}

function waitForWindowLoad() {
  if (document.readyState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener("load", () => resolve(), { once: true });
  });
}

function waitForImages() {
  const images = Array.from(document.images);
  return Promise.all(
    images.map((img) => {
      if (img.complete) {
        return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
      }
      return new Promise((resolve) => {
        const done = () => {
          img.removeEventListener("load", done);
          img.removeEventListener("error", done);
          resolve();
        };
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
      });
    })
  );
}

async function waitForAllAssets() {
  // Đợi window load xong + chờ #profileView được inject vào DOM
  await Promise.all([waitForWindowLoad(), waitForElement("#profileView")]);
  // Chờ thêm #mapView (nếu partials/map.html được fetch sau) tối đa 2.5s
  await waitForElement("#mapView", 2500);
  await nextFrame();

  // Đợi toàn bộ font chữ và hình ảnh hoàn tất nạp
  const fontReady = document.fonts?.ready
    ? document.fonts.ready.catch(() => {})
    : Promise.resolve();

  await Promise.all([fontReady, waitForImages()]);
  await nextFrame();
}

// Tạo bản sao profile giữ nguyên giao diện & SVG, tránh trùng id (như aliceSuitcaseClip)
function cloneProfileClean(profileView, extraClass) {
  const clone = profileView.cloneNode(true);
  clone.removeAttribute("id");
  clone.classList.add("intro-profile-clone", extraClass);

  // Đổi tên các id bên trong bản sao để không xung đột clipPath / URL tham chiếu SVG
  const idMap = new Map();
  clone.querySelectorAll("[id]").forEach((el, index) => {
    const oldId = el.id;
    const newId = `${oldId}-intro-${index}`;
    idMap.set(oldId, newId);
    el.id = newId;
  });

  if (idMap.size > 0) {
    clone.querySelectorAll("*").forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        let val = attr.value;
        let changed = false;
        for (const [oldId, newId] of idMap.entries()) {
          if (val.includes(`url(#${oldId})`)) {
            val = val.replaceAll(`url(#${oldId})`, `url(#${newId})`);
            changed = true;
          }
          if (attr.name === "href" && val === `#${oldId}`) {
            val = `#${newId}`;
            changed = true;
          }
        }
        if (changed) {
          el.setAttribute(attr.name, val);
        }
      }
    });
  }

  // Đảm bảo không thể bấm hoặc focus trong lúc animation chạy
  clone.querySelectorAll("a, button, input, textarea").forEach((el) => {
    el.setAttribute("tabindex", "-1");
  });

  return clone;
}

function finishWithoutMotion(loader) {
  loader?.remove();
  document.body.classList.remove("intro-active", "intro-logo-pending");
}

function runLogoStamp(profileView) {
  const logoWrap = profileView.querySelector(".logo-wrapper");
  if (!logoWrap) {
    document.body.classList.remove("intro-logo-pending");
    return;
  }

  document.body.classList.remove("intro-logo-pending");
  logoWrap.classList.remove("intro-logo-stamping");
  void logoWrap.offsetWidth;
  logoWrap.classList.add("intro-logo-stamping");

  // Rung nhẹ thẻ profile đúng thời điểm Logo đập xuống
  setTimeout(() => {
    profileView.classList.remove("intro-card-shake");
    void profileView.offsetWidth;
    profileView.classList.add("intro-card-shake");
  }, TIMING.stampImpactDelayMs);

  setTimeout(() => {
    logoWrap.classList.remove("intro-logo-stamping");
    profileView.classList.remove("intro-card-shake");
  }, TIMING.stampCleanupMs + TIMING.stampImpactDelayMs);
}

async function runIntroSequence() {
  const loader = document.getElementById("introLoader");
  const envWrap = document.getElementById("introEnvelopeWrap");
  const envelope = document.getElementById("introEnvelope");
  const letterMask = document.getElementById("envLetterMask");
  const flapStage = document.getElementById("envFlapStage");
  const flap = document.getElementById("envFlap");
  const seal = document.getElementById("envSeal");

  if (!loader || !envWrap || !envelope || !letterMask || !flapStage || !flap || !seal) {
    document.body.classList.remove("intro-active", "intro-logo-pending");
    return;
  }

  await waitForAllAssets();

  const profileView = document.getElementById("profileView");
  if (!profileView || profileView.classList.contains("hidden") || prefersReducedMotion()) {
    finishWithoutMotion(loader);
    return;
  }

  // Bước 1: Chỉnh bao thư từ nghiêng 30° về vuông góc
  envWrap.classList.remove("is-loading");
  envWrap.classList.add("is-straight");
  await wait(TIMING.straightenMs);

  // Bước 2: Mở dấu sáp và mở nắp bao thư 3D
  seal.classList.add("is-broken");
  await wait(TIMING.sealBreakMs);

  flap.classList.add("is-open");
  setTimeout(() => {
    flapStage.classList.add("is-flap-behind");
  }, TIMING.flapMidpointSwapMs);
  await wait(TIMING.flapOpenTotalMs);

  // Đo kích thước thực tế của #profileView & bao thư khi đã thẳng
  const realRect = profileView.getBoundingClientRect();
  const envRect = envelope.getBoundingClientRect();

  // Tính tỷ lệ thu nhỏ để bức thư profile nằm gọn bên trong bao thư
  const peekScale = Math.min(
    (envRect.width * 0.72) / realRect.width,
    (envRect.height * 0.84) / realRect.height
  );
  const miniHeight = realRect.height * peekScale;
  const liftPx = envRect.height * 0.5 + miniHeight * 0.5 + 14;
  const envShiftY = Math.min(180, window.innerHeight * 0.22);

  // Tạo bản sao profile (chưa có Logo) đặt bên trong túi bao thư
  const miniLetter = cloneProfileClean(profileView, "intro-mini-letter");
  miniLetter.style.width = `${realRect.width}px`;
  miniLetter.style.height = `${realRect.height}px`;
  miniLetter.style.setProperty("--peek-scale", String(peekScale));
  miniLetter.style.setProperty("--lift-px", `${liftPx}px`);
  letterMask.appendChild(miniLetter);

  await nextFrame();
  miniLetter.classList.add("is-visible");

  // Bước 3: Profile thu nhỏ bay lên từ trong bao thư, bao thư hạ nhẹ để giữ trọn khung nhìn
  envWrap.style.setProperty("--env-shift-y", `${envShiftY}px`);
  envWrap.classList.remove("is-straight");
  envWrap.classList.add("is-lowered");
  miniLetter.classList.add("is-flying-out");
  await wait(TIMING.flyOutMs);

  // Bước 4: Đưa sang lớp cố định ở đúng tọa độ vừa bay ra và phóng to trong 0.5s về kích thước hiện tại
  const fromRect = miniLetter.getBoundingClientRect();
  const fixedLetter = cloneProfileClean(profileView, "intro-fixed-letter");
  fixedLetter.style.left = `${realRect.left}px`;
  fixedLetter.style.top = `${realRect.top}px`;
  fixedLetter.style.width = `${realRect.width}px`;
  fixedLetter.style.height = `${realRect.height}px`;

  const startDx = fromRect.left + fromRect.width / 2 - (realRect.left + realRect.width / 2);
  const startDy = fromRect.top + fromRect.height / 2 - (realRect.top + realRect.height / 2);
  const startScale = fromRect.width / realRect.width;

  fixedLetter.style.transform = `translate3d(${startDx}px, ${startDy}px, 0) scale(${startScale})`;
  loader.appendChild(fixedLetter);
  miniLetter.style.visibility = "hidden";

  void fixedLetter.offsetWidth;
  envWrap.classList.remove("is-lowered");
  envWrap.classList.add("is-dismissing");
  fixedLetter.classList.add("is-expanding");

  await wait(TIMING.expandMs);

  // Bước 5: Trả lại #profileView thật (vẫn chưa có Logo) rồi chạy đóng mộc Logo
  loader.remove();
  document.body.classList.remove("intro-active");

  await nextFrame();
  runLogoStamp(profileView);
}

runIntroSequence();