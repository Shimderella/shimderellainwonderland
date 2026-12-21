// Điều phối tương tác bản đồ: hover/focus/click/keydown trên hotspot và reset trạng thái bản đồ
import { openBuildingModal } from "./modal.js";
import { openContractModal } from "./contract.js";
import { wasMapGestureActive } from "./map-touch.js";

function getElements() {
  return {
    mapViewport: document.getElementById("mapViewport"),
    mapCanvas: document.getElementById("mapCanvas"),
    layerCitadel: document.getElementById("layerCitadel"),
    layerLibrary: document.getElementById("layerLibrary"),
    hotspots: Array.from(document.querySelectorAll(".map-hotspots .hotspot")),
  };
}

function getLayerByBuilding(buildingKey) {
  const { layerCitadel, layerLibrary } = getElements();
  if (buildingKey === "citadel") return layerCitadel;
  if (buildingKey === "library") return layerLibrary;
  return null;
}

function clearIntroPulse() {
  const { layerCitadel, layerLibrary } = getElements();
  layerCitadel?.classList.remove("intro-pulse");
  layerLibrary?.classList.remove("intro-pulse");
}

export function clearMapHighlights() {
  const { layerCitadel, layerLibrary } = getElements();
  layerCitadel?.classList.remove("is-active", "intro-pulse");
  layerLibrary?.classList.remove("is-active", "intro-pulse");
}

function activateBuilding(buildingKey) {
  clearMapHighlights();

  if (buildingKey === "citadel") {
    openContractModal();
    return;
  }

  openBuildingModal(buildingKey);
}

export function resetMapZoom() {
  const { mapViewport, mapCanvas } = getElements();
  clearMapHighlights();

  if (mapViewport) {
    mapViewport.scrollLeft = 0;
    mapViewport.scrollTop = 0;
  }

  if (mapCanvas) {
    mapCanvas.style.transform = "";
    mapCanvas.style.transformOrigin = "";
  }
}

export function initMap() {
  const { hotspots } = getElements();
  if (!hotspots.length) return;

  for (const hotspot of hotspots) {
    const buildingKey = hotspot.dataset.building;
    if (!buildingKey) continue;

    // Bỏ qua touch để tránh dính trạng thái sáng (sticky hover) trên điện thoại
    hotspot.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return;
      const layer = getLayerByBuilding(buildingKey);
      if (!layer) return;
      clearIntroPulse();
      layer.classList.add("is-active");
    });

    hotspot.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "touch") return;
      const layer = getLayerByBuilding(buildingKey);
      if (!layer || document.activeElement === hotspot) return;
      layer.classList.remove("is-active");
    });

    hotspot.addEventListener("focus", () => {
      const layer = getLayerByBuilding(buildingKey);
      if (!layer) return;
      clearIntroPulse();
      layer.classList.add("is-active");
    });

    hotspot.addEventListener("blur", () => {
      const layer = getLayerByBuilding(buildingKey);
      if (!layer) return;
      layer.classList.remove("is-active");
    });

    hotspot.addEventListener("click", (event) => {
      if (wasMapGestureActive()) {
        event.preventDefault();
        return;
      }
      activateBuilding(buildingKey);
    });

    hotspot.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      activateBuilding(buildingKey);
    });
  }
}