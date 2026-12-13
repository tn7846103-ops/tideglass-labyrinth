import { WINGS } from './config.js';
import { SoundEngine } from './audio.js';
import { AutomapRenderer } from './automapRenderer.js';
import { InputController } from './input.js';
import { MazeRenderer } from './mazeRenderer.js';
import { MazeSimulation } from './simulation.js';
import {
  findAdjacentBrittleWall,
  firePrismPing,
  toggleSluiceValves,
  useGlassbreakerChisel,
} from './tools.js';

function formatClock(seconds) {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function formatPar(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Main Tideglass Labyrinth application controller coordinating simulation ticks,
 * dual canvas rendering, DOM HUD bindings, and wing transitions.
 */
export class TideglassApp {
  constructor() {
    this.mazeCanvas = document.getElementById('mazeCanvas');
    this.automapCanvas = document.getElementById('automapCanvas');

    this.sound = new SoundEngine();
    this.sim = new MazeSimulation(this.sound);
    this.mazeRenderer = new MazeRenderer(this.mazeCanvas);
    this.automapRenderer = new AutomapRenderer(this.automapCanvas);

    this.dom = {
      wingSubtitle: document.getElementById('wingSubtitle'),
      hudTimer: document.getElementById('hudTimer'),
      hudPar: document.getElementById('hudPar'),
      hudSteps: document.getElementById('hudSteps'),
      hudShortcuts: document.getElementById('hudShortcuts'),
      hudKeys: document.getElementById('hudKeys'),
      hudExitState: document.getElementById('hudExitState'),
      hudTideFill: document.getElementById('hudTideFill'),
      hudTidePct: document.getElementById('hudTidePct'),
      hudTideStatus: document.getElementById('hudTideStatus'),
      hudChartPct: document.getElementById('hudChartPct'),
      hudSluicePhase: document.getElementById('hudSluicePhase'),
      hudSeedTag: document.getElementById('hudSeedTag'),
      wingObjectiveText: document.getElementById('wingObjectiveText'),
      undertowBanner: document.getElementById('undertowBanner'),
      undertowText: document.getElementById('undertowText'),
      toastBanner: document.getElementById('toastBanner'),
      startOverlay: document.getElementById('startOverlay'),
      endOverlay: document.getElementById('endOverlay'),
      endRankSeal: document.getElementById('endRankSeal'),
      endKicker: document.getElementById('endKicker'),
      endTitle: document.getElementById('endTitle'),
      endTime: document.getElementById('endTime'),
      endPar: document.getElementById('endPar'),
      endSteps: document.getElementById('endSteps'),
      endPeakTide: document.getElementById('endPeakTide'),
      endCharted: document.getElementById('endCharted'),
      endShortcuts: document.getElementById('endShortcuts'),
      endScore: document.getElementById('endScore'),
      endOptEff: document.getElementById('endOptEff'),
      wingSelect: document.getElementById('wingSelect'),
      btnReset: document.getElementById('btnReset'),
      btnNewSeed: document.getElementById('btnNewSeed'),
      btnMute: document.getElementById('btnMute'),
      btnBegin: document.getElementById('btnBegin'),
      btnNextWing: document.getElementById('btnNextWing'),
      btnReplayWing: document.getElementById('btnReplayWing'),
      toolChisel: document.getElementById('toolChisel'),
      toolSluice: document.getElementById('toolSluice'),
      toolPing: document.getElementById('toolPing'),
      chiselCount: document.getElementById('chiselCount'),
      sluiceCount: document.getElementById('sluiceCount'),
      pingCount: document.getElementById('pingCount'),
    };

    this.endShown = false;
    this.lastTime = performance.now();

    this.applyQueryParams();
    this.bindUiControls();
    this.input = new InputController(this);
    this.syncHud();

    window.__tideglass = this;
    requestAnimationFrame((now) => this.tick(now));
  }

  applyQueryParams() {
    const params = new URLSearchParams(window.location.search);
    const wingParam = Number(params.get('wing'));
    const seedParam = Number(params.get('seed'));
    const wingIdx =
      Number.isInteger(wingParam) && wingParam >= 1 && wingParam <= WINGS.length
        ? wingParam - 1
        : 0;
    const seed = Number.isInteger(seedParam) && seedParam > 0 ? seedParam : 1;
    this.sim.loadWing(wingIdx, seed);
    this.dom.wingSelect.value = String(wingIdx);
  }

  bindUiControls() {
    this.dom.btnBegin.addEventListener('click', () => {
      this.dismissStartBanner();
      this.sim.beginRun();
    });

    this.dom.wingSelect.addEventListener('change', (e) => {
      const idx = Number(e.target.value);
      this.loadWing(idx, this.sim.seedToken);
    });

    this.dom.btnReset.addEventListener('click', () => this.resetWing());
    this.dom.btnNewSeed.addEventListener('click', () => this.newTideSeed());
    this.dom.btnMute.addEventListener('click', () => this.toggleMute());

    this.dom.toolChisel.addEventListener('click', () => {
      this.dismissStartBanner();
      this.sim.beginRun();
      useGlassbreakerChisel(this.sim);
    });
    this.dom.toolSluice.addEventListener('click', () => {
      this.dismissStartBanner();
      this.sim.beginRun();
      toggleSluiceValves(this.sim);
    });
    this.dom.toolPing.addEventListener('click', () => {
      this.dismissStartBanner();
      this.sim.beginRun();
      firePrismPing(this.sim);
    });

    this.dom.btnReplayWing.addEventListener('click', () => this.resetWing());
    this.dom.btnNextWing.addEventListener('click', () => {
      if (this.sim.failed) {
        this.resetWing();
        return;
      }
      const nextIdx = (this.sim.wingIndex + 1) % WINGS.length;
      this.loadWing(nextIdx, this.sim.seedToken);
    });
  }

  isStartHidden() {
    return this.dom.startOverlay.classList.contains('hidden');
  }

  dismissStartBanner() {
    this.dom.startOverlay.classList.add('hidden');
    this.sim.beginRun();
  }

  loadWing(index, seedToken) {
    this.endShown = false;
    this.dom.endOverlay.classList.add('hidden');
    this.dom.wingSelect.value = String(index);
    this.sim.loadWing(index, seedToken);
    this.syncHud();
  }

  resetWing() {
    this.loadWing(this.sim.wingIndex, this.sim.seedToken);
    this.dismissStartBanner();
  }

  newTideSeed() {
    const nextSeed = this.sim.seedToken + 1;
    this.loadWing(this.sim.wingIndex, nextSeed);
    this.dismissStartBanner();
  }

  toggleMute() {
    const muted = this.sound.toggleMute();
    this.dom.btnMute.textContent = muted ? 'Muted' : 'Sound On';
  }

  syncHud() {
    const sim = this.sim;
    const cfg = sim.wingConfig;
    const chartedPct = sim.getChartPercent();
    const tideRounded = Math.round(sim.tide);

    this.dom.wingSubtitle.textContent = `Wing ${cfg.index + 1} · ${cfg.name}`;
    this.dom.hudTimer.textContent = formatClock(sim.elapsed);
    this.dom.hudPar.textContent = `PAR ${formatPar(cfg.parSeconds)}`;
    this.dom.hudSteps.textContent = `${sim.steps} · ${sim.backtracks}↩`;
    this.dom.hudShortcuts.textContent = `SHORTCUTS ${sim.shortcutsBreached}/${sim.maze.brittleWalls.length}`;

    const collected = sim.getCollectedKeysCount();
    this.dom.hudKeys.textContent = `${collected} / ${sim.maze.keys.length}`;
    this.dom.hudExitState.textContent = sim.isExitUnlocked() ? 'SPIRE OPEN' : 'SPIRE SEALED';

    this.dom.hudTideFill.style.width = `${tideRounded}%`;
    this.dom.hudTidePct.textContent = `${tideRounded}%`;
    this.dom.hudTideStatus.textContent =
      tideRounded >= 75 ? 'SURGING!' : tideRounded >= 45 ? 'BASINS FLOODED' : 'LOW EBB';

    this.dom.hudChartPct.textContent = `${chartedPct}% CHARTED`;
    this.dom.hudSeedTag.textContent = `TIDE #${sim.seedToken}`;
    this.dom.wingObjectiveText.textContent = cfg.objective;

    if (sim.maze.sluiceGates.length === 0) {
      this.dom.hudSluicePhase.textContent = 'NO GATES';
      this.dom.hudSluicePhase.className = 'sluice-badge';
    } else if (sim.coralOpen) {
      this.dom.hudSluicePhase.textContent = 'CORAL OPEN';
      this.dom.hudSluicePhase.className = 'sluice-badge coral';
    } else {
      this.dom.hudSluicePhase.textContent = 'COBALT OPEN';
      this.dom.hudSluicePhase.className = 'sluice-badge cobalt';
    }

    this.dom.chiselCount.textContent = String(sim.chiselCharges);
    this.dom.pingCount.textContent = String(sim.pingCharges);

    const adjGlass = findAdjacentBrittleWall(sim, sim.facing);
    this.dom.toolChisel.disabled = sim.chiselCharges <= 0;
    this.dom.toolChisel.classList.toggle('ready', Boolean(adjGlass && sim.chiselCharges > 0));
    this.dom.toolSluice.disabled = sim.maze.sluiceGates.length === 0;
    this.dom.toolPing.disabled = sim.pingCharges <= 0;

    // Undertow dead-end proximity cue
    const undertow = sim.getUndertowLevel();
    if (undertow > 0 && !sim.finished && !sim.failed) {
      this.dom.undertowBanner.classList.remove('hidden');
      this.dom.undertowText.textContent =
        undertow >= 0.9
          ? 'Dead end reached — turn back before tide surges!'
          : 'Undertow echo — dead end ahead';
    } else {
      this.dom.undertowBanner.classList.add('hidden');
    }

    if (sim.toastText) {
      this.dom.toastBanner.textContent = sim.toastText;
      this.dom.toastBanner.classList.remove('hidden');
    } else {
      this.dom.toastBanner.classList.add('hidden');
    }

    if ((sim.finished || sim.failed) && !this.endShown) {
      this.showEndModal();
    }
  }

  showEndModal() {
    this.endShown = true;
    const sim = this.sim;
    const cfg = sim.wingConfig;
    const summary = sim.computeResultSummary();

    if (sim.failed) {
      this.dom.endRankSeal.textContent = '!';
      this.dom.endKicker.textContent = 'HIGH TIDE OVERRUN · CHAMBER FLOODED';
      this.dom.endTitle.textContent = `${cfg.name} Submerged`;
      this.dom.btnNextWing.textContent = 'Retry Wing';
    } else {
      this.dom.endRankSeal.textContent = summary.rank;
      this.dom.endKicker.textContent = `WING ${cfg.index + 1} CLEARED · LIGHTHOUSE UNSEALED`;
      this.dom.endTitle.textContent = `${cfg.name} Charted`;
      this.dom.btnNextWing.textContent =
        cfg.index === WINGS.length - 1 ? 'Play Wing 1' : `Enter Wing ${cfg.index + 2}`;
    }

    this.dom.endTime.textContent = formatClock(sim.elapsed);
    this.dom.endPar.textContent = `PAR ${formatPar(cfg.parSeconds)}.0`;
    this.dom.endSteps.textContent = `${sim.steps} · ${sim.backtracks}↩`;
    this.dom.endPeakTide.textContent = `PEAK TIDE ${summary.peakTide}%`;
    this.dom.endCharted.textContent = `${summary.chartedPct}%`;
    this.dom.endShortcuts.textContent = `SHORTCUTS ${sim.shortcutsBreached}/${sim.maze.brittleWalls.length}`;
    this.dom.endScore.textContent = sim.failed ? '0' : summary.score.toLocaleString('en-US');
    this.dom.endOptEff.textContent =
      summary.wardenCount > 0
        ? `ROUTE ${summary.efficiency}% · ${summary.wardenAlerts} ALERTS`
        : `ROUTE ${summary.efficiency}%`;
    this.dom.endOverlay.classList.remove('hidden');
  }

  tick(now) {
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const timeSec = now / 1000;

    this.sim.update(dt);
    this.mazeRenderer.render(this.sim, timeSec);
    this.automapRenderer.render(this.sim, timeSec);
    this.syncHud();

    requestAnimationFrame((next) => this.tick(next));
  }
}

new TideglassApp();
