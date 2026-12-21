// Điểm khởi động chính: nạp partials, khởi tạo module, điều hướng Profile <-> Bản đồ & phím Esc
import { loadPartials } from "./loader.js";
import { initModal, isBuildingModalOpen, closeBuildingModal } from "./modal.js";
import { initMap, clearMapHighlights, resetMapZoom } from "./map.js";
import { initMapTouch, resetMobileMapTransform } from "./map-touch.js";
import {
  initEnvelope,
  isEnvelopeStageOpen,
  cancelEnvelopeSequence,
} from "./envelope.js";
import {
  initContract,
  isContractModalOpen,
  closeContractModal,
} from "./contract.js";
import {
  playRabbitTransition,
  isRabbitTransitionRunning,
} from "./rabbit-transition.js";

const INTRO_PULSE_MS = 1600;

let introPulseTimer = null;

function getElements() {
  return {
    profileView:
      document.getElementById("profileView") ??
      document.querySelector(".profile-container"),
    enterBtn:
      document.getElementById("enterWonderlandBtn") ??
      document.querySelector(".wonderland-btn"),
    mapView:
      document.getElementById("mapView") ??
      document.querySelector(".map-view"),
    backBtn:
      document.getElementById("backToProfileBtn") ??
      document.querySelector(".back-btn"),
    mapCanvas:
      document.getElementById("mapCanvas") ??
      document.querySelector(".map-canvas"),
    layerCitadel:
      document.getElementById("layerCitadel") ??
      document.querySelector(".layer-citadel"),
    layerLibrary:
      document.getElementById("layerLibrary") ??
      document.querySelector(".layer-library"),
  };
}

function clearIntroPulseTimer() {
  if (introPulseTimer) {
    clearTimeout(introPulseTimer);
    introPulseTimer = null;
  }
}

function triggerIntroPulse() {
  const { layerCitadel, layerLibrary } = getElements();
  clearIntroPulseTimer();

  layerCitadel?.classList.add("intro-pulse");
  layerLibrary?.classList.add("intro-pulse");

  introPulseTimer = setTimeout(() => {
    introPulseTimer = null;
    layerCitadel?.classList.remove("intro-pulse");
    layerLibrary?.classList.remove("intro-pulse");
  }, INTRO_PULSE_MS);
}

function enterMap() {
  const { profileView, mapView, mapCanvas, backBtn } = getElements();
  if (!profileView || !mapView || isRabbitTransitionRunning()) return;
  if (!mapView.classList.contains("hidden")) return;

  clearIntroPulseTimer();
  clearMapHighlights();
  closeBuildingModal();

  playRabbitTransition({
    onMidpoint: () => {
      profileView.classList.add("hidden");
      mapView.classList.remove("hidden");
      resetMapZoom();
      resetMobileMapTransform();
      mapCanvas?.classList.remove("map-revealed");
    },
    onRevealStart: () => {
      requestAnimationFrame(() => {
        mapCanvas?.classList.add("map-revealed");
      });
    },
    onComplete: () => {
      triggerIntroPulse();
      backBtn?.focus({ preventScroll: true });
    },
  });
}

function backToProfile() {
  const { profileView, mapView, mapCanvas, enterBtn } = getElements();
  if (!profileView || !mapView || isRabbitTransitionRunning()) return;
  if (!profileView.classList.contains("hidden")) return;

  clearIntroPulseTimer();
  clearMapHighlights();
  closeBuildingModal();
  if (isContractModalOpen()) {
    closeContractModal();
  }

  playRabbitTransition({
    onMidpoint: () => {
      resetMapZoom();
      resetMobileMapTransform();
      mapCanvas?.classList.remove("map-revealed");
      mapView.classList.add("hidden");
      profileView.classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "auto" });
    },
    onComplete: () => {
      enterBtn?.focus({ preventScroll: true });
    },
  });
}

function bindNavigation() {
  const { enterBtn, backBtn } = getElements();
  enterBtn?.addEventListener("click", enterMap);
  backBtn?.addEventListener("click", backToProfile);
}

function bindGlobalKeyboard() {
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || isRabbitTransitionRunning()) return;

    // Ưu tiên đóng lớp giao diện nằm trên cùng trước
    if (isEnvelopeStageOpen()) {
      cancelEnvelopeSequence();
      return;
    }

    if (isContractModalOpen()) {
      closeContractModal();
      return;
    }

    if (isBuildingModalOpen()) {
      closeBuildingModal();
    }
  });
}

function showBootstrapError() {
  const banner = document.createElement("div");
  banner.setAttribute("role", "alert");
  banner.style.cssText = [
    "max-width: 480px",
    "margin: auto",
    "padding: 20px 24px",
    "border-radius: 14px",
    "border: 2px solid #d4a359",
    "background: #fffaf0",
    "color: #232931",
    "font-family: Quicksand, sans-serif",
    "text-align: center",
    "line-height: 1.6",
    "box-shadow: 0 12px 28px rgba(31, 78, 121, 0.16)",
  ].join(";");

  banner.innerHTML =
    "<strong>Không thể nạp giao diện.</strong><br />" +
    "Hãy mở dự án qua máy chủ cục bộ (ví dụ: <code>python3 -m http.server 8000</code>) " +
    "thay vì mở trực tiếp bằng đường dẫn <code>file://</code>.";

  document.body.prepend(banner);
}

async function bootstrap() {
  try {
    await loadPartials();
  } catch (error) {
    console.error("Lỗi khởi tạo partials:", error);
    showBootstrapError();
    return;
  }

  initModal();
  initMap();
  initMapTouch();
  initEnvelope();
  initContract();
  bindNavigation();
  bindGlobalKeyboard();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
} else {
  bootstrap();
}