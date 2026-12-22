// Cover-fit toàn màn hình + pan/zoom cho cả máy tính & cảm ứng (khóa tối thiểu tại mức phủ kín 4 mép)

const MIN_SCALE = 1;
const MAX_SCALE = 3.2;
const DRAG_THRESHOLD_PX = 8;
const CLICK_SUPPRESS_MS = 260;

const state = {
  coverW: 0,
  coverH: 0,
  scale: MIN_SCALE,
  tx: 0,
  ty: 0,
  isPanning: false,
  isMousePanning: false,
  isPinching: false,
  didMove: false,
  lastGestureEndAt: 0,
  panStartX: 0,
  panStartY: 0,
  panStartTx: 0,
  panStartTy: 0,
  pinchStartDist: 1,
  pinchStartScale: MIN_SCALE,
  pinchLocalX: 0,
  pinchLocalY: 0,
};

let isInitialized = false;
let resizeObserver = null;

function getElements() {
  return {
    mapView: document.getElementById("mapView"),
    mapViewport: document.getElementById("mapViewport"),
    mapCanvas: document.getElementById("mapCanvas"),
    mapBase:
      document.querySelector(".map-base") ??
      document.querySelector("#mapCanvas img"),
  };
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function getTouchDistance(t1, t2) {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

function getPointRelativeToCenter(clientX, clientY, vpRect) {
  return {
    fx: clientX - (vpRect.left + vpRect.width / 2),
    fy: clientY - (vpRect.top + vpRect.height / 2),
  };
}

function getPanBounds(mapViewport, mapCanvas, scale) {
  const vpRect = mapViewport.getBoundingClientRect();
  const vpW = vpRect.width || mapViewport.clientWidth;
  const vpH = vpRect.height || mapViewport.clientHeight;
  const baseW = state.coverW || mapCanvas.offsetWidth;
  const baseH = state.coverH || mapCanvas.offsetHeight;

  if (!vpW || !vpH || !baseW || !baseH) {
    return { maxX: 0, maxY: 0 };
  }

  return {
    maxX: Math.max(0, (baseW * scale - vpW) / 2 - 0.5),
    maxY: Math.max(0, (baseH * scale - vpH) / 2 - 0.5),
  };
}

function applyTransform({ disableTransition = false } = {}) {
  const { mapViewport, mapCanvas } = getElements();
  if (!mapViewport || !mapCanvas) return;

  state.scale = clamp(state.scale, MIN_SCALE, MAX_SCALE);

  const { maxX, maxY } = getPanBounds(mapViewport, mapCanvas, state.scale);
  state.tx = clamp(state.tx, -maxX, maxX);
  state.ty = clamp(state.ty, -maxY, maxY);

  if (disableTransition) {
    mapCanvas.style.transition = "none";
  }

  mapCanvas.style.transform = `translate3d(${state.tx}px, ${state.ty}px, 0) scale(${state.scale})`;
}

// Tính lại kích thước gốc của #mapCanvas sao cho đúng tỷ lệ ảnh và luôn phủ kín 4 mép #mapViewport
export function syncMapCoverSize() {
  const { mapView, mapViewport, mapCanvas, mapBase } = getElements();
  if (!mapViewport || !mapCanvas || mapView?.classList.contains("hidden")) {
    return;
  }

  const vpRect = mapViewport.getBoundingClientRect();
  const vpW = vpRect.width || mapViewport.clientWidth;
  const vpH = vpRect.height || mapViewport.clientHeight;
  if (!vpW || !vpH) return;

  const natW = mapBase?.naturalWidth || 0;
  const natH = mapBase?.naturalHeight || 0;
  if (!natW || !natH) return;

  // Cộng +2px để tránh lộ viền mảnh 1px do làm tròn subpixel khi màn hình scale 125%/150%
  const coverScale = Math.max((vpW + 2) / natW, (vpH + 2) / natH);
  state.coverW = natW * coverScale;
  state.coverH = natH * coverScale;

  mapCanvas.style.width = `${state.coverW}px`;
  mapCanvas.style.height = `${state.coverH}px`;

  if (state.scale > MIN_SCALE || state.tx !== 0 || state.ty !== 0 || mapCanvas.style.transform) {
    applyTransform({ disableTransition: true });
  }
}

function startPan(clientX, clientY) {
  state.isPanning = true;
  state.isPinching = false;
  state.panStartX = clientX;
  state.panStartY = clientY;
  state.panStartTx = state.tx;
  state.panStartTy = state.ty;
}

function startPinch(t1, t2, mapViewport) {
  const vpRect = mapViewport.getBoundingClientRect();
  const midX = (t1.clientX + t2.clientX) / 2;
  const midY = (t1.clientY + t2.clientY) / 2;
  const { fx, fy } = getPointRelativeToCenter(midX, midY, vpRect);
  const dist = Math.max(getTouchDistance(t1, t2), 1);

  state.isPinching = true;
  state.isPanning = false;
  state.didMove = true;
  state.pinchStartDist = dist;
  state.pinchStartScale = state.scale;
  state.pinchLocalX = (fx - state.tx) / state.scale;
  state.pinchLocalY = (fy - state.ty) / state.scale;
}

function finishGesture() {
  const { mapViewport } = getElements();
  if (state.didMove) {
    state.lastGestureEndAt = performance.now();
  }
  state.isPanning = false;
  state.isMousePanning = false;
  state.isPinching = false;
  state.didMove = false;
  mapViewport?.classList.remove("is-dragging");
}

export function wasMapGestureActive() {
  if (state.didMove) return true;
  return performance.now() - state.lastGestureEndAt < CLICK_SUPPRESS_MS;
}

export function resetMobileMapTransform() {
  const { mapViewport, mapCanvas } = getElements();

  state.scale = MIN_SCALE;
  state.tx = 0;
  state.ty = 0;
  state.isPanning = false;
  state.isMousePanning = false;
  state.isPinching = false;
  state.didMove = false;
  state.lastGestureEndAt = 0;

  mapViewport?.classList.remove("is-dragging");

  if (mapCanvas) {
    mapCanvas.style.transition = "";
    mapCanvas.style.transform = "";
  }

  syncMapCoverSize();
}

export function initMapTouch() {
  const { mapView, mapViewport, mapCanvas, mapBase } = getElements();
  if (!mapViewport || !mapCanvas || isInitialized) return;
  isInitialized = true;

  // Ngăn kéo ảnh ma mặc định của trình duyệt khi giữ chuột kéo bản đồ
  mapViewport.addEventListener("dragstart", (event) => {
    event.preventDefault();
  });

  // Chặn click lạc phát sinh ngay sau khi kéo hoặc zoom xong
  mapViewport.addEventListener(
    "click",
    (event) => {
      if (wasMapGestureActive()) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true
  );

  // --- Cảm ứng (điện thoại, tablet, laptop màn hình chạm) ---
  mapViewport.addEventListener(
    "touchstart",
    (event) => {
      if (mapView?.classList.contains("hidden")) return;
      syncMapCoverSize();

      if (event.touches.length === 1) {
        state.didMove = false;
        startPan(event.touches[0].clientX, event.touches[0].clientY);
      } else if (event.touches.length >= 2) {
        startPinch(event.touches[0], event.touches[1], mapViewport);
      }
    },
    { passive: true }
  );

  mapViewport.addEventListener(
    "touchmove",
    (event) => {
      if (mapView?.classList.contains("hidden")) return;

      if (event.touches.length >= 2) {
        if (event.cancelable) event.preventDefault();
        if (!state.isPinching) {
          startPinch(event.touches[0], event.touches[1], mapViewport);
        }

        const vpRect = mapViewport.getBoundingClientRect();
        const t1 = event.touches[0];
        const t2 = event.touches[1];
        const dist = Math.max(getTouchDistance(t1, t2), 1);
        const midX = (t1.clientX + t2.clientX) / 2;
        const midY = (t1.clientY + t2.clientY) / 2;
        const { fx, fy } = getPointRelativeToCenter(midX, midY, vpRect);

        const nextScale = clamp(
          state.pinchStartScale * (dist / state.pinchStartDist),
          MIN_SCALE,
          MAX_SCALE
        );
        state.scale = nextScale;
        state.tx = fx - state.pinchLocalX * nextScale;
        state.ty = fy - state.pinchLocalY * nextScale;
        applyTransform({ disableTransition: true });
        return;
      }

      if (event.touches.length === 1 && state.isPanning) {
        const touch = event.touches[0];
        const dx = touch.clientX - state.panStartX;
        const dy = touch.clientY - state.panStartY;

        if (!state.didMove && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          state.didMove = true;
        }

        if (state.didMove) {
          if (event.cancelable) event.preventDefault();
          state.tx = state.panStartTx + dx;
          state.ty = state.panStartTy + dy;
          applyTransform({ disableTransition: true });
        }
      }
    },
    { passive: false }
  );

  const handleTouchEnd = (event) => {
    if (event.touches.length >= 2) {
      startPinch(event.touches[0], event.touches[1], mapViewport);
      return;
    }

    if (event.touches.length === 1) {
      startPan(event.touches[0].clientX, event.touches[0].clientY);
      return;
    }

    finishGesture();
  };

  mapViewport.addEventListener("touchend", handleTouchEnd, { passive: true });
  mapViewport.addEventListener("touchcancel", () => finishGesture(), { passive: true });

  // --- Chuột trên máy tính: kéo để di chuyển bản đồ ---
  mapViewport.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" || event.button !== 0) return;
    if (mapView?.classList.contains("hidden")) return;

    syncMapCoverSize();
    state.isMousePanning = true;
    state.didMove = false;
    state.panStartX = event.clientX;
    state.panStartY = event.clientY;
    state.panStartTx = state.tx;
    state.panStartTy = state.ty;
  });

  window.addEventListener("pointermove", (event) => {
    if (!state.isMousePanning || event.pointerType === "touch") return;

    const dx = event.clientX - state.panStartX;
    const dy = event.clientY - state.panStartY;

    if (!state.didMove && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      state.didMove = true;
      mapViewport.classList.add("is-dragging");
    }

    if (state.didMove) {
      state.tx = state.panStartTx + dx;
      state.ty = state.panStartTy + dy;
      applyTransform({ disableTransition: true });
    }
  });

  const handlePointerEnd = (event) => {
    if (!state.isMousePanning || event.pointerType === "touch") return;
    finishGesture();
  };

  window.addEventListener("pointerup", handlePointerEnd);
  window.addEventListener("pointercancel", handlePointerEnd);

  // --- Lăn chuột / chụm trackpad: zoom đúng vị trí con trỏ, khóa >= MIN_SCALE (1) ---
  mapViewport.addEventListener(
    "wheel",
    (event) => {
      if (mapView?.classList.contains("hidden")) return;
      event.preventDefault();
      syncMapCoverSize();

      let deltaY = event.deltaY;
      if (event.deltaMode === 1) deltaY *= 16;
      else if (event.deltaMode === 2) deltaY *= window.innerHeight;

      const sensitivity = event.ctrlKey ? 0.008 : 0.0018;
      const zoomFactor = Math.exp(-deltaY * sensitivity);
      const nextScale = clamp(state.scale * zoomFactor, MIN_SCALE, MAX_SCALE);

      if (nextScale === state.scale) {
        applyTransform({ disableTransition: true });
        return;
      }

      const vpRect = mapViewport.getBoundingClientRect();
      const { fx, fy } = getPointRelativeToCenter(event.clientX, event.clientY, vpRect);
      const localX = (fx - state.tx) / state.scale;
      const localY = (fy - state.ty) / state.scale;

      state.scale = nextScale;
      state.tx = fx - localX * nextScale;
      state.ty = fy - localY * nextScale;
      applyTransform({ disableTransition: true });
    },
    { passive: false }
  );

  // --- Tự tính lại kích thước phủ kín khi đổi kích thước cửa sổ hoặc nạp xong ảnh ---
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      syncMapCoverSize();
    });
    resizeObserver.observe(mapViewport);
  }

  window.addEventListener("resize", syncMapCoverSize);
  window.visualViewport?.addEventListener("resize", syncMapCoverSize);
  window.addEventListener("orientationchange", syncMapCoverSize);
  mapBase?.addEventListener("load", syncMapCoverSize);

  syncMapCoverSize();
}