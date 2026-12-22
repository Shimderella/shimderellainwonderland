// Điều phối animation loading:
// Bao thư trượt xoay từ đỉnh màn hình -> giảm tốc dừng ở giữa nghiêng 30°
// -> đợi tải xong toàn bộ -> hiện bàn tay chỉ vào sáp niêm phong
// -> chờ người dùng bấm -> xoay thẳng -> mở nắp -> profile bay ra -> phóng to 0.5s -> đóng mộc Logo

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const TIMING = {
  slideInMs: 1620,
  handPauseMs: 160,
  straightenMs: 620,
  sealBreakMs: 180,
  flapMidpointSwapMs: 240,
  flapOpenTotalMs: 620,
  flyOutMs: 640,
  expandMs: 500,
  stampImpactDelayMs: 260,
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
  await Promise.all([waitForWindowLoad(), waitForElement("#profileView")]);
  await waitForElement("#mapView", 2500);
  await nextFrame();

  const fontReady = document.fonts?.ready
    ? document.fonts.ready.catch(() => {})
    : Promise.resolve();

  await Promise.all([fontReady, waitForImages()]);
  await nextFrame();
}

function waitForSealClick(envWrap, seal) {
  return new Promise((resolve) => {
    let opened = false;
    const handleOpen = (event) => {
      if (opened) return;
      opened = true;
      event.preventDefault();
      event.stopPropagation();
      envWrap.removeEventListener("click", handleOpen);
      seal.removeEventListener("click", handleOpen);
      resolve();
    };

    seal.disabled = false;
    seal.addEventListener("click", handleOpen);
    envWrap.addEventListener("click", handleOpen);
  });
}

function cloneProfileClean(profileView, extraClass) {
  const clone = profileView.cloneNode(true);
  clone.removeAttribute("id");
  clone.classList.add("intro-profile-clone", extraClass);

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
  const pointerHand = document.getElementById("envPointerHand");

  if (
    !loader ||
    !envWrap ||
    !envelope ||
    !letterMask ||
    !flapStage ||
    !flap ||
    !seal
  ) {
    document.body.classList.remove("intro-active", "intro-logo-pending");
    return;
  }

  if (prefersReducedMotion()) {
    await waitForAllAssets();
    finishWithoutMotion(loader);
    return;
  }

  // Nạp tài nguyên song song ngay trong lúc lá thư trượt vào từ đỉnh
  const assetsPromise = waitForAllAssets();

  // Bước 1: Đẩy lá thư từ trên đỉnh màn hình, vừa trượt vừa xoay và chậm dần tới 30°
  await nextFrame();
  void envWrap.offsetWidth;
  envWrap.classList.remove("is-pre-enter");
  envWrap.classList.add("is-entering");

  await wait(TIMING.slideInMs);
  envWrap.classList.remove("is-entering");
  envWrap.classList.add("is-settled");

  // Đảm bảo mọi phần tử đã tải xong trước khi mở khóa click & hiện bàn tay chỉ
  await assetsPromise;

  const profileView = document.getElementById("profileView");
  if (!profileView || profileView.classList.contains("hidden")) {
    finishWithoutMotion(loader);
    return;
  }

  // Bước 2: Hiện bàn tay chỉ vào ra ở sáp niêm phong & đợi người dùng bấm
  await wait(TIMING.handPauseMs);
  envWrap.classList.add("is-waiting-open");
  pointerHand?.classList.add("is-visible");

  await waitForSealClick(envWrap, seal);

  // Ẩn bàn tay, khóa nút sáp và chạy tiếp animation mở thư như hiện tại
  pointerHand?.classList.remove("is-visible");
  envWrap.classList.remove("is-waiting-open", "is-settled");
  seal.disabled = true;

  // Bước 3: Chỉnh bao thư từ nghiêng 30° về vuông góc
  envWrap.classList.add("is-straight");
  await wait(TIMING.straightenMs);

  // Bước 4: Mở dấu sáp & lật nắp bao thư 3D (tam giác xanh hướng đúng lên trên)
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

  const peekScale = Math.min(
    (envRect.width * 0.72) / realRect.width,
    (envRect.height * 0.84) / realRect.height
  );
  const miniHeight = realRect.height * peekScale;
  const liftPx = envRect.height * 0.5 + miniHeight * 0.5 + 14;
  const envShiftY = Math.min(180, window.innerHeight * 0.22);

  const miniLetter = cloneProfileClean(profileView, "intro-mini-letter");
  miniLetter.style.width = `${realRect.width}px`;
  miniLetter.style.height = `${realRect.height}px`;
  miniLetter.style.setProperty("--peek-scale", String(peekScale));
  miniLetter.style.setProperty("--lift-px", `${liftPx}px`);
  letterMask.appendChild(miniLetter);

  await nextFrame();
  miniLetter.classList.add("is-visible");

  // Bước 5: Profile thu nhỏ bay lên, bao thư hạ xuống nhẹ
  envWrap.style.setProperty("--env-shift-y", `${envShiftY}px`);
  envWrap.classList.remove("is-straight");
  envWrap.classList.add("is-lowered");
  miniLetter.classList.add("is-flying-out");
  await wait(TIMING.flyOutMs);

  // Bước 6: Phóng to bản sao trong 0.5s về kích thước hiện tại của profile
  const fromRect = miniLetter.getBoundingClientRect();
  const fixedLetter = cloneProfileClean(profileView, "intro-fixed-letter");
  fixedLetter.style.left = `${realRect.left}px`;
  fixedLetter.style.top = `${realRect.top}px`;
  fixedLetter.style.width = `${realRect.width}px`;
  fixedLetter.style.height = `${realRect.height}px`;

  const startDx =
    fromRect.left + fromRect.width / 2 - (realRect.left + realRect.width / 2);
  const startDy =
    fromRect.top + fromRect.height / 2 - (realRect.top + realRect.height / 2);
  const startScale = fromRect.width / realRect.width;

  fixedLetter.style.transform = `translate3d(${startDx}px, ${startDy}px, 0) scale(${startScale})`;
  loader.appendChild(fixedLetter);
  miniLetter.style.visibility = "hidden";

  void fixedLetter.offsetWidth;
  envWrap.classList.remove("is-lowered");
  envWrap.classList.add("is-dismissing");
  fixedLetter.classList.add("is-expanding");

  await wait(TIMING.expandMs);

  // Bước 7: Hiện profile thật rồi đóng mộc ra Logo hiện tại
  loader.remove();
  document.body.classList.remove("intro-active");

  await nextFrame();
  runLogoStamp(profileView);
}

runIntroSequence();