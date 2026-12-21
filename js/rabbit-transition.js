// Điều khiển chuyển cảnh Thỏ Trắng & 12 đám mây SVG giữa màn hình Profile và Bản đồ

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

// Khớp với thời lượng & delay trong css/rabbit-transition.css
// - Pha phủ mây bắt đầu từ 550ms, hoàn tất khoảng ~1840ms
// - Thỏ Trắng chạy trong 2300ms (0 -> 2300ms)
// - Pha rẽ mây bắt đầu từ 2420ms, tan hết khoảng ~3760ms
const TIMING = {
  coverStart: 550,
  midpointSwap: 2000,
  partStart: 2420,
  cleanupEnd: 3820,
};

let isRunning = false;
let activeRunId = 0;
let activeResolve = null;
const activeWaiters = new Set();

function getElements() {
  const overlay = document.getElementById("rabbitCloudTransition");
  return {
    overlay,
    actor: overlay?.querySelector(".rabbit-actor") ?? null,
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

function resetTransitionInstant(els) {
  const { overlay, actor } = els;
  if (!overlay) return;

  overlay.classList.add("no-transition");
  overlay.classList.remove("is-active", "phase-cover", "phase-part");
  actor?.classList.remove("is-hopping");
  // Ép reflow để mây về ngay vị trí chờ ngoài màn hình mà không trượt ngược
  void overlay.offsetWidth;
  overlay.classList.remove("no-transition");
}

export function isRabbitTransitionRunning() {
  return isRunning;
}

export function cancelRabbitTransition() {
  if (!isRunning && !activeWaiters.size) return;

  activeRunId += 1;
  clearAllWaiters();
  resetTransitionInstant(getElements());
  isRunning = false;

  if (activeResolve) {
    const finish = activeResolve;
    activeResolve = null;
    finish(false);
  }
}

/**
 * Chạy chuỗi chuyển cảnh Thỏ Trắng & đám mây.
 * @param {object} [callbacks]
 * @param {() => void} [callbacks.onMidpoint] - Gọi khi mây & nền trời đã che kín màn hình (dùng để đổi view)
 * @param {() => void} [callbacks.onRevealStart] - Gọi đúng lúc mây bắt đầu rẽ ra (dùng để bật zoom mở bản đồ)
 * @param {() => void} [callbacks.onComplete] - Gọi khi mây tan hết và lớp phủ đã thu gọn
 * @returns {Promise<boolean>} true nếu hoàn tất, false nếu đang bận hoặc bị hủy
 */
export function playRabbitTransition({
  onMidpoint,
  onRevealStart,
  onComplete,
} = {}) {
  if (isRunning) {
    return Promise.resolve(false);
  }

  const els = getElements();
  const { overlay, actor } = els;

  // Chế độ giảm chuyển động hoặc thiếu phần tử SVG: đổi màn hình trực tiếp
  if (prefersReducedMotion() || !overlay || !actor) {
    onMidpoint?.();
    onRevealStart?.();
    onComplete?.();
    return Promise.resolve(true);
  }

  isRunning = true;
  const runId = ++activeRunId;

  return new Promise((resolve) => {
    activeResolve = resolve;

    const finishRun = (completed) => {
      if (runId !== activeRunId) return;
      isRunning = false;
      activeResolve = null;
      resolve(completed);
    };

    const run = async () => {
      try {
        resetTransitionInstant(els);
        overlay.classList.add("is-active");

        await nextFrame();
        if (runId !== activeRunId) return;

        actor.classList.add("is-hopping");

        if (!(await wait(TIMING.coverStart, runId))) return;
        overlay.classList.add("phase-cover");

        if (!(await wait(TIMING.midpointSwap - TIMING.coverStart, runId))) return;
        onMidpoint?.();

        if (!(await wait(TIMING.partStart - TIMING.midpointSwap, runId))) return;
        actor.classList.remove("is-hopping");
        overlay.classList.remove("phase-cover");
        overlay.classList.add("phase-part");
        onRevealStart?.();

        if (!(await wait(TIMING.cleanupEnd - TIMING.partStart, runId))) return;
        resetTransitionInstant(els);
        onComplete?.();
        finishRun(true);
      } catch (error) {
        console.error("Lỗi trong chuyển cảnh Thỏ Trắng:", error);
        if (runId === activeRunId) {
          resetTransitionInstant(els);
          finishRun(false);
        }
      }
    };

    run();
  });
}