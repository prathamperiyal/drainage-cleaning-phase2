import { mat4 } from './math3d.js';
import { Renderer3D } from './engine3d.js';
import { DrainagePhase2Simulation, MACHINE_STATES } from './simulation.js';

const CAMERA_PRESETS = {
  overview: { az: 0.72, el: 0.52, dist: 14.8, target: [0.4, 1.15, 1.1] },
  mesh: { az: 0.48, el: 0.36, dist: 8.2, target: [2.2, 1.0, 0.0] },
  collector: { az: 1.18, el: 0.44, dist: 9.8, target: [0.1, 1.4, 2.7] },
  top: { az: 0.0, el: 1.42, dist: 16.5, target: [0.4, 0.5, 1.2] },
  sensor: { az: -0.55, el: 0.34, dist: 7.4, target: [-1.4, 1.4, -0.4] },
};

function init() {
  const canvas = document.getElementById('viewport');
  const labelsLayer = document.getElementById('labels-layer');
  const renderer = new Renderer3D(canvas);
  const sim = new DrainagePhase2Simulation();

  // Apply initial camera preset
  const p0 = CAMERA_PRESETS.overview;
  renderer.camera.setPreset(p0.az, p0.el, p0.dist, p0.target);

  // Create annotation DOM elements
  const labelEls = new Map();
  let showLabels = true;

  // Controls
  const waterSlider = document.getElementById('water-level');
  const minSlider = document.getElementById('min-level');
  const flowSlider = document.getElementById('flow-speed');
  const trashSlider = document.getElementById('trash-rate');
  const speedSlider = document.getElementById('machine-speed');

  const waterVal = document.getElementById('water-level-val');
  const minVal = document.getElementById('min-level-val');
  const flowVal = document.getElementById('flow-speed-val');
  const trashVal = document.getElementById('trash-rate-val');
  const speedVal = document.getElementById('machine-speed-val');

  const autoToggle = document.getElementById('auto-mode');
  const labelsToggle = document.getElementById('show-labels');
  const pauseBtn = document.getElementById('btn-pause');

  function syncSlidersToUI() {
    waterSlider.value = Math.round(sim.waterLevel * 100);
    minSlider.value = Math.round(sim.minWaterLevel * 100);
    flowSlider.value = Math.round(sim.flowSpeed * 100);
    trashSlider.value = Math.round(sim.trashRate * 100);
    speedSlider.value = Math.round(sim.machineSpeed * 100);

    waterVal.textContent = `${waterSlider.value}%`;
    minVal.textContent = `${minSlider.value}%`;
    flowVal.textContent = `${(sim.flowSpeed).toFixed(2)}x`;
    trashVal.textContent = `${(sim.trashRate).toFixed(2)}x`;
    speedVal.textContent = `${(sim.machineSpeed).toFixed(2)}x`;
  }
  syncSlidersToUI();

  waterSlider.addEventListener('input', () => {
    sim.waterLevel = Number(waterSlider.value) / 100;
    syncSlidersToUI();
  });
  minSlider.addEventListener('input', () => {
    sim.minWaterLevel = Number(minSlider.value) / 100;
    syncSlidersToUI();
  });
  flowSlider.addEventListener('input', () => {
    sim.flowSpeed = Number(flowSlider.value) / 100;
    syncSlidersToUI();
  });
  trashSlider.addEventListener('input', () => {
    sim.trashRate = Number(trashSlider.value) / 100;
    syncSlidersToUI();
  });
  speedSlider.addEventListener('input', () => {
    sim.machineSpeed = Number(speedSlider.value) / 100;
    syncSlidersToUI();
  });

  autoToggle.addEventListener('change', () => {
    sim.autoMode = autoToggle.checked;
  });
  labelsToggle.addEventListener('change', () => {
    showLabels = labelsToggle.checked;
    labelsLayer.style.display = showLabels ? 'block' : 'none';
  });

  pauseBtn.addEventListener('click', () => {
    sim.paused = !sim.paused;
    pauseBtn.textContent = sim.paused ? 'Resume Simulation' : 'Pause Simulation';
    pauseBtn.classList.toggle('btn-accent', sim.paused);
  });

  document.getElementById('btn-drop-trash').addEventListener('click', () => {
    sim.spawnTrashBatch(8);
  });
  document.getElementById('btn-empty-bin').addEventListener('click', () => {
    sim.emptyBin();
  });

  // Scenario buttons
  document.getElementById('sc-low').addEventListener('click', () => {
    sim.waterLevel = 0.20;
    sim.flowSpeed = 0.25;
    syncSlidersToUI();
  });
  document.getElementById('sc-normal').addEventListener('click', () => {
    sim.waterLevel = 0.58;
    sim.flowSpeed = 0.65;
    syncSlidersToUI();
  });
  document.getElementById('sc-high').addEventListener('click', () => {
    sim.waterLevel = 0.88;
    sim.flowSpeed = 1.25;
    syncSlidersToUI();
  });

  // Camera preset buttons
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-preset');
      const preset = CAMERA_PRESETS[key];
      if (!preset) return;
      renderer.camera.setPreset(preset.az, preset.el, preset.dist, preset.target);
      document.querySelectorAll('[data-preset]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // STL Export button
  document.getElementById('btn-export-stl').addEventListener('click', () => {
    const stlText = sim.exportSTL();
    const blob = new Blob([stlText], { type: 'model/stl' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'drainage_phase2_3d_model.stl';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // Telemetry DOM elements
  const badgeEl = document.getElementById('status-badge');
  const stateEl = document.getElementById('tel-state');
  const levelEl = document.getElementById('tel-level');
  const trappedEl = document.getElementById('tel-trapped');
  const collectedEl = document.getElementById('tel-collected');
  const cyclesEl = document.getElementById('tel-cycles');
  const levelBarFill = document.getElementById('level-bar-fill');
  const levelBarThresh = document.getElementById('level-bar-thresh');

  let lastTime = performance.now();

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    sim.step(dt);
    renderer.camera.update(dt);

    const { items, waterSurface, annotations } = sim.buildRenderScene();
    const viewProj = renderer.render(
      items,
      waterSurface,
      sim.simTime,
      sim.flowSpeed,
      sim.meshX
    );

    // Project 3D annotation pins
    if (showLabels) {
      const rect = canvas.getBoundingClientRect();
      for (const ann of annotations) {
        let el = labelEls.get(ann.id);
        if (!el) {
          el = document.createElement('div');
          el.className = 'pin-label';
          el.innerHTML = `<span class="pin-num">${ann.num}</span><span class="pin-text">${ann.label}</span>`;
          labelsLayer.appendChild(el);
          labelEls.set(ann.id, el);
        }
        const proj = mat4.projectToScreen(ann.pos, viewProj, rect.width, rect.height);
        if (proj.visible && proj.x > 10 && proj.x < rect.width - 10 && proj.y > 10 && proj.y < rect.height - 10) {
          el.style.opacity = '1';
          el.style.transform = `translate(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px) translate(-50%, -100%)`;
        } else {
          el.style.opacity = '0';
        }
      }
    }

    // Update Telemetry HUD
    const sufficient = sim.isFlowSufficient();
    const active = sim.autoMode ? sufficient : true;
    badgeEl.textContent = sim.paused
      ? 'PAUSED'
      : active
      ? 'AUTO-CLEANING ACTIVE'
      : 'STANDBY (LOW WATER)';
    badgeEl.className = 'status-badge ' + (sim.paused ? 'paused' : active ? 'active' : 'standby');

    stateEl.textContent = MACHINE_STATES[sim.state] || sim.state;
    levelEl.textContent = `${Math.round(sim.waterLevel * 100)}% / Min ${Math.round(sim.minWaterLevel * 100)}%`;
    trappedEl.textContent = String(sim.getTrappedAtMeshCount());
    collectedEl.textContent = String(sim.collectedCount);
    cyclesEl.textContent = String(sim.cyclesCompleted);

    levelBarFill.style.width = `${Math.round(sim.waterLevel * 100)}%`;
    levelBarFill.style.background = sufficient ? 'var(--green)' : 'var(--amber)';
    levelBarThresh.style.left = `${Math.round(sim.minWaterLevel * 100)}%`;

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

window.addEventListener('DOMContentLoaded', init);
