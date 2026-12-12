import { TILE_TYPES } from './config.js';
import { firePrismPing, toggleSluiceValves, useGlassbreakerChisel } from './tools.js';

const KEY_TO_DIR = {
  ArrowUp: { dx: 0, dy: -1 },
  KeyW: { dx: 0, dy: -1 },
  ArrowRight: { dx: 1, dy: 0 },
  KeyD: { dx: 1, dy: 0 },
  ArrowDown: { dx: 0, dy: 1 },
  KeyS: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 },
  KeyA: { dx: -1, dy: 0 },
};

/**
 * Binds keyboard controls, canvas click-to-move / brittle-glass shatter / right-click ping,
 * and sidebar tool card interactions.
 */
export class InputController {
  constructor(app) {
    this.app = app;
    this.pressedCodes = new Set();
    this.bindEvents();
  }

  bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) {
        return;
      }

      const sim = this.app.sim;
      const dir = KEY_TO_DIR[e.code];
      if (dir) {
        e.preventDefault();
        this.pressedCodes.add(e.code);
        sim.heldDir = dir;
        if (!this.app.isStartHidden()) {
          this.app.dismissStartBanner();
        }
        sim.queueDirection(dir.dx, dir.dy);
        return;
      }

      if (e.code === 'Digit1' || e.code === 'KeyQ') {
        e.preventDefault();
        if (!this.app.isStartHidden()) this.app.dismissStartBanner();
        sim.beginRun();
        useGlassbreakerChisel(sim);
      } else if (e.code === 'Digit2' || e.code === 'KeyE') {
        e.preventDefault();
        if (!this.app.isStartHidden()) this.app.dismissStartBanner();
        sim.beginRun();
        toggleSluiceValves(sim);
      } else if (e.code === 'Digit3' || e.code === 'Space') {
        e.preventDefault();
        if (!this.app.isStartHidden()) this.app.dismissStartBanner();
        sim.beginRun();
        firePrismPing(sim);
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        this.app.resetWing();
      } else if (e.code === 'KeyN') {
        e.preventDefault();
        this.app.newTideSeed();
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        this.app.toggleMute();
      } else if (e.code === 'Enter' && !this.app.isStartHidden()) {
        e.preventDefault();
        this.app.dismissStartBanner();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.pressedCodes.delete(e.code);
      if (KEY_TO_DIR[e.code]) {
        const nextCode = [...this.pressedCodes].find((c) => KEY_TO_DIR[c]);
        this.app.sim.heldDir = nextCode ? KEY_TO_DIR[nextCode] : null;
      }
    });

    const canvas = this.app.mazeCanvas;
    canvas.addEventListener('click', (e) => {
      if (!this.app.isStartHidden()) {
        this.app.dismissStartBanner();
      }
      const sim = this.app.sim;
      const tile = this.app.mazeRenderer.screenToTile(e.clientX, e.clientY);
      if (tile.x < 0 || tile.y < 0 || tile.x >= sim.maze.cols || tile.y >= sim.maze.rows) {
        return;
      }

      const cellType = sim.grid[tile.y][tile.x];
      const manhattan = Math.abs(tile.x - sim.player.x) + Math.abs(tile.y - sim.player.y);
      if (cellType === TILE_TYPES.BRITTLE_GLASS && manhattan === 1) {
        sim.beginRun();
        useGlassbreakerChisel(sim, tile);
        return;
      }

      if (
        (cellType === TILE_TYPES.SLUICE_CORAL && !sim.coralOpen) ||
        (cellType === TILE_TYPES.SLUICE_COBALT && sim.coralOpen)
      ) {
        sim.beginRun();
        toggleSluiceValves(sim);
        return;
      }

      sim.setAutoPathTo(tile.x, tile.y);
    });

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.app.isStartHidden()) {
        this.app.dismissStartBanner();
      }
      this.app.sim.beginRun();
      firePrismPing(this.app.sim);
    });
  }
}
