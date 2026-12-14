// Muninn Visualizers Studio Controller.
// Orchestrates 8 interactive isometric CS plates: 4 driven live by muninn.wasm
// and 4 interactive 3D algorithm & data-structure playgrounds.

import { VizWorker } from "./viz-core.js";
import { createBigOPlate, createEuclidPlate, createMachinePlate, createRecursionPlate } from "./viz-wasm.js";
import { createGraphsPlate, createHashingPlate, createSortingPlate, createTreesPlate } from "./viz-cs.js";

export function initVisualizers({ openInPlayground }) {
  const modePlaygroundBtn = document.querySelector("#mode-playground");
  const modeVizBtn = document.querySelector("#mode-visualizers");
  const playgroundView = document.querySelector("#playground-view");
  const studio = document.querySelector("#visualizer-studio");
  const stage = document.querySelector("#viz-stage");
  const titleEl = document.querySelector("#viz-title");
  const badgeEl = document.querySelector("#viz-badge");
  const tabButtons = [...document.querySelectorAll(".viz-tab")];

  if (!modePlaygroundBtn || !modeVizBtn || !playgroundView || !studio || !stage) {
    return;
  }

  const worker = new VizWorker();
  let mode = "playground";
  let activePlateId = "big-o";
  let activePlate = null;

  const ctx = {
    worker,
    openInPlayground(source, title) {
      setMode("playground");
      openInPlayground(source, title);
    },
  };

  const factories = {
    "big-o": () => createBigOPlate(ctx),
    sorting: () => createSortingPlate(),
    graphs: () => createGraphsPlate(),
    trees: () => createTreesPlate(),
    hashing: () => createHashingPlate(),
    recursion: () => createRecursionPlate(ctx),
    euclid: () => createEuclidPlate(ctx),
    machine: () => createMachinePlate(ctx),
  };

  function mountPlate(plateId) {
    const id = factories[plateId] ? plateId : "big-o";
    if (activePlate) {
      activePlate.unmount();
      activePlate = null;
    }
    activePlateId = id;
    for (const btn of tabButtons) {
      btn.setAttribute("aria-selected", String(btn.dataset.plate === id));
    }
    const plate = factories[id]();
    activePlate = plate;
    if (titleEl) titleEl.textContent = plate.title;
    if (badgeEl) {
      const engine = plate.engine || "Interactive 3D";
      badgeEl.textContent = engine;
      badgeEl.classList.toggle("is-wasm", engine === "muninn.wasm");
    }
    plate.mount(stage);
  }

  function setMode(nextMode, plateId) {
    const isViz = nextMode === "visualizers";
    mode = isViz ? "visualizers" : "playground";
    modePlaygroundBtn.setAttribute("aria-selected", String(!isViz));
    modeVizBtn.setAttribute("aria-selected", String(isViz));
    playgroundView.hidden = isViz;
    studio.hidden = !isViz;

    if (isViz) {
      const targetPlate = plateId && factories[plateId] ? plateId : activePlateId;
      mountPlate(targetPlate);
      const nextHash = targetPlate === "big-o" ? "#visualizers" : `#visualizers/${targetPlate}`;
      if (window.location.hash !== nextHash) {
        history.replaceState(null, "", nextHash);
      }
    } else {
      if (activePlate) {
        activePlate.unmount();
        activePlate = null;
      }
      if (window.location.hash.startsWith("#visualizers")) {
        history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    }
  }

  modePlaygroundBtn.addEventListener("click", () => setMode("playground"));
  modeVizBtn.addEventListener("click", () => setMode("visualizers"));

  for (const btn of tabButtons) {
    btn.addEventListener("click", () => {
      const plate = btn.dataset.plate;
      if (mode !== "visualizers") {
        setMode("visualizers", plate);
      } else if (plate !== activePlateId) {
        mountPlate(plate);
        const nextHash = plate === "big-o" ? "#visualizers" : `#visualizers/${plate}`;
        history.replaceState(null, "", nextHash);
      }
    });
  }

  function syncFromHash() {
    const h = window.location.hash.replace(/^#/, "");
    if (h === "visualizers" || h.startsWith("visualizers/")) {
      const sub = h.split("/")[1] || "big-o";
      setMode("visualizers", sub);
    } else if (mode === "visualizers") {
      setMode("playground");
    }
  }

  window.addEventListener("hashchange", syncFromHash);
  syncFromHash();
}
