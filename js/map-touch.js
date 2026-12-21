// Xử lý kéo 1 ngón (pan) và phóng to/thu nhỏ 2 ngón (pinch-to-zoom) trên điện thoại

const MOBILE_QUERY = "(max-width: 768px)";
const MIN_SCALE = 1;
const MAX_SCALE = 3.2;
const DRAG_THRESHOLD_PX = 8;
const CLICK_SUPPRESS_MS = 320;

const state = {
  scale: 1,
  tx: 0,
  ty: 0,
  isPanning: false,
  isPinching: false,
  didMove: false,
  lastGestureEndAt: 0,
  panStartX: 0,
  panStartY: 0,
  panStartTx: 0,
  panStartTy: 0,
  pinchStartDist: 1,
  pinchStartScale: 1,
  pinchLocalX: 0,
  pinchLocalY: 0,
};

let isInitialized = false;

function getElements() {
  return {
    mapView: document.getElementById("mapView"),
    mapViewport: document.getElementById("mapViewport"),
    mapCanvas: document.getElementById("mapCanvas"),
    mapBase: document.querySelector(".map-base"),
  };
}

function isMobileViewport() {
  return window.matchMedia(MOBILE_QUERY).matches;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function getTouchDistance(t1, t2) {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

function getTouchMidpointRelativeToCenter(t1, t2, vpRect) {
  const midX = (t1.clientX + t2.clientX) / 2;
  const midY = (t1.clientY + t2.clientY) / 2;
  return {
    fx: midX - (vpRect.left + vpRect.width / 2),
    fy: midY - (vpRect.top + vpRect.height / 2),
  };
}

function getPanBounds(mapViewport, mapCanvas, scale) {
  const vpW = mapViewport.clientWidth;
  const vpH = mapViewport.clientHeight;
  const baseW = mapCanvas.offsetWidth;
  const baseH = mapCanvas.offsetHeight;

  if (!vpW || !vpH || !baseW || !baseH) {
    return { maxX: 0, maxY: 0 };
  }

  return {
    maxX: Math.max(0, (baseW * scale - vpW) / 2),
    maxY: Math.max(0, (baseH * scale - vpH) / 2),
  };
}

function applyTransform({ disableTransition = false } = {}) {
  const { mapViewport, mapCanvas } = getElements();
  if (!mapViewport || !mapCanvas) return;

  const { maxX, maxY } = getPanBounds(mapViewport, mapCanvas, state.scale);
  state.tx = clamp(state.tx, -maxX, maxX);
  state.ty = clamp(state.ty, -maxY, maxY);

  if (disableTransition) {
    mapCanvas.style.transition = "none";
  }

  mapCanvas.style.transform = `translate3d(${state.tx}px, ${state.ty}px, 0) scale(${state.scale})`;
}

function startPan(touch) {
  state.isPanning = true;
  state.isPinching = false;
  state.panStartX = touch.clientX;
  state.panStartY = touch.clientY;
  state.panStartTx = state.tx;
  state.panStartTy = state.ty;
}

function startPinch(t1, t2, mapViewport) {
  const vpRect = mapViewport.getBoundingClientRect();
  const { fx, fy } = getTouchMidpointRelativeToCenter(t1, t2, vpRect);
  const dist = Math.max(getTouchDistance(t1, t2), 1);

  state.isPinching = true;
  state.isPanning = false;
  state.didMove = true;
  state.pinchStartDist = dist;
  state.pinchStartScale = state.scale;
  // Quy đổi điểm giữa 2 ngón về tọa độ gốc trên bản đồ để giữ đúng vị trí đang phóng to
  state.pinchLocalX = (fx - state.tx) / state.scale;
  state.pinchLocalY = (fy - state.ty) / state.scale;
}

function finishGesture() {
  if (state.didMove) {
    state.lastGestureEndAt = performance.now();
  }
  state.isPanning = false;
  state.isPinching = false;
  state.didMove = false;
}

export function wasMapGestureActive() {
  if (state.didMove) return true;
  return performance.now() - state.lastGestureEndAt < CLICK_SUPPRESS_MS;
}

export function resetMobileMapTransform() {
  const { mapCanvas } = getElements();

  state.scale = 1;
  state.tx = 0;
  state.ty = 0;
  state.isPanning = false;
  state.isPinching = false;
  state.didMove = false;
  state.lastGestureEndAt = 0;

  if (mapCanvas) {
    mapCanvas.style.transition = "";
    mapCanvas.style.transform = "";
  }
}

export function initMapTouch() {
  const { mapView, mapViewport, mapCanvas, mapBase } = getElements();
  if (!mapViewport || !mapCanvas || isInitialized) return;
  isInitialized = true;

  // Giữ touchstart ở chế độ passive để không chặn sự kiện click khi người dùng chạm nhẹ hotspot
  mapViewport.addEventListener(
    "touchstart",
    (event) => {
      if (!isMobileViewport() || mapView?.classList.contains("hidden")) return;

      if (event.touches.length === 1) {
        state.didMove = false;
        startPan(event.touches[0]);
      } else if (event.touches.length >= 2) {
        startPinch(event.touches[0], event.touches[1], mapViewport);
      }
    },
    { passive: true }
  );

  mapViewport.addEventListener(
    "touchmove",
    (event) => {
      if (!isMobileViewport() || mapView?.classList.contains("hidden")) return;

      if (event.touches.length >= 2) {
        if (event.cancelable) event.preventDefault();
        if (!state.isPinching) {
          startPinch(event.touches[0], event.touches[1], mapViewport);
        }

        const vpRect = mapViewport.getBoundingClientRect();
        const t1 = event.touches[0];
        const t2 = event.touches[1];
        const dist = Math.max(getTouchDistance(t1, t2), 1);
        const { fx, fy } = getTouchMidpointRelativeToCenter(t1, t2, vpRect);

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
    if (!isMobileViewport()) {
      finishGesture();
      return;
    }

    if (event.touches.length >= 2) {
      startPinch(event.touches[0], event.touches[1], mapViewport);
      return;
    }

    if (event.touches.length === 1) {
      // Còn 1 ngón trên màn hình sau khi thu/phóng: chuyển mượt sang kéo 1 ngón
      startPan(event.touches[0]);
      return;
    }

    finishGesture();
  };

  mapViewport.addEventListener("touchend", handleTouchEnd, { passive: true });
  mapViewport.addEventListener("touchcancel", () => finishGesture(), { passive: true });

  const handleViewportChange = () => {
    if (!isMobileViewport()) {
      resetMobileMapTransform();
      return;
    }
    if (mapCanvas.style.transform) {
      applyTransform({ disableTransition: true });
    }
  };

  window.addEventListener("resize", handleViewportChange);
  window.addEventListener("orientationchange", handleViewportChange);
  mapBase?.addEventListener("load", handleViewportChange);
}