import { SCORING, TILE_TYPES, WINGS } from './config.js';
import {
  canEnterFrom,
  computeDeadEndDepths,
  computeShortestPath,
  coordKey,
  generateWingMaze,
} from './mazeGenerator.js';
import { spawnWingWardens, updateWardens } from './wardens.js';

export class MazeSimulation {
  constructor(soundEngine) {
    this.sound = soundEngine;
    this.wingIndex = 0;
    this.seedToken = 1;
    this.started = false;
    this.finished = false;
    this.failed = false;
    this.elapsed = 0;
    this.steps = 0;
    this.backtracks = 0;
    this.shortcutsBreached = 0;
    this.sluiceFlips = 0;
    this.pingsUsed = 0;
    this.tide = 10;
    this.peakTide = 10;
    this.coralOpen = true;
    this.particles = [];
    this.ripples = [];
    this.activePing = null;
    this.toastText = '';
    this.toastTimer = 0;
    this.echoCooldown = 0;
    this.wardenCooldown = 0;
    this.wardenAlerts = 0;
    this.wardens = [];
    this.autoPath = [];
    this.moveCooldown = 0;
    this.queuedDir = null;
    this.heldDir = null;
    this.facing = { dx: 1, dy: 0 };

    this.loadWing(0, 1);
  }

  get wingConfig() {
    return WINGS[this.wingIndex];
  }

  loadWing(wingIndex, seedToken = this.seedToken) {
    this.wingIndex = Math.max(0, Math.min(WINGS.length - 1, wingIndex));
    this.seedToken = seedToken;
    this.maze = generateWingMaze(this.wingConfig, this.seedToken);
    this.grid = this.maze.grid.map((row) => new Int32Array(row));
    this.deadEndDepths = this.maze.deadEndDepths;

    this.player = { x: this.maze.start.x, y: this.maze.start.y };
    this.visualPos = { x: this.maze.start.x, y: this.maze.start.y };
    this.moveFrom = { x: this.maze.start.x, y: this.maze.start.y };
    this.moveProgress = 1;
    this.moveDuration = 0.135;

    this.started = false;
    this.finished = false;
    this.failed = false;
    this.elapsed = 0;
    this.steps = 0;
    this.backtracks = 0;
    this.shortcutsBreached = 0;
    this.sluiceFlips = 0;
    this.pingsUsed = 0;
    this.tide = 10;
    this.peakTide = 10;
    this.coralOpen = true;

    this.chiselCharges = this.wingConfig.chisels;
    this.pingCharges = this.wingConfig.pings;
    this.explored = new Set();
    this.visited = new Set([coordKey(this.player.x, this.player.y)]);
    this.flaggedDeadEnds = new Set();
    this.trailSegments = [];
    this.particles = [];
    this.ripples = [];
    this.activePing = null;
    this.autoPath = [];
    this.queuedDir = null;
    this.facing = { dx: 1, dy: 0 };
    this.toastText = '';
    this.toastTimer = 0;
    this.echoCooldown = 0;
    this.wardenCooldown = 0;
    this.wardenAlerts = 0;
    this.wardens = spawnWingWardens(this.maze, this.wingConfig);

    this.revealAroundPlayer();
  }

  beginRun() {
    this.started = true;
  }

  showToast(message, duration = 2.4) {
    this.toastText = message;
    this.toastTimer = duration;
  }

  refreshDeadEndDepths() {
    this.deadEndDepths = computeDeadEndDepths(this.grid, [
      this.maze.start,
      this.maze.exit,
      ...this.maze.keys,
    ]);
  }

  /**
   * Reveals the player's cell, surrounding architectural walls, and open corridor sightlines.
   */
  revealAroundPlayer() {
    const px = this.player.x;
    const py = this.player.y;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = px + dx;
        const ty = py + dy;
        if (tx >= 0 && ty >= 0 && tx < this.maze.cols && ty < this.maze.rows) {
          this.explored.add(coordKey(tx, ty));
        }
      }
    }

    const rays = [
      { dx: 0, dy: -1 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: -1, dy: 0 },
    ];

    for (const ray of rays) {
      for (let step = 1; step <= 4; step++) {
        const tx = px + ray.dx * step;
        const ty = py + ray.dy * step;
        if (tx < 0 || ty < 0 || tx >= this.maze.cols || ty >= this.maze.rows) break;
        this.explored.add(coordKey(tx, ty));
        // Reveal adjacent wall frame alongside corridor sightline
        for (const side of rays) {
          const sx = tx + side.dx;
          const sy = ty + side.dy;
          if (sx >= 0 && sy >= 0 && sx < this.maze.cols && sy < this.maze.rows) {
            this.explored.add(coordKey(sx, sy));
          }
        }
        const tile = this.grid[ty][tx];
        if (
          tile === TILE_TYPES.WALL ||
          tile === TILE_TYPES.BRITTLE_GLASS ||
          (tile === TILE_TYPES.SLUICE_CORAL && !this.coralOpen) ||
          (tile === TILE_TYPES.SLUICE_COBALT && this.coralOpen)
        ) {
          break;
        }
      }
    }
  }

  getChartPercent() {
    let walkableTotal = 0;
    let walkableCharted = 0;
    for (let y = 1; y < this.maze.rows - 1; y++) {
      for (let x = 1; x < this.maze.cols - 1; x++) {
        if (this.grid[y][x] !== TILE_TYPES.WALL) {
          walkableTotal++;
          if (this.explored.has(coordKey(x, y))) {
            walkableCharted++;
          }
        }
      }
    }
    return walkableTotal === 0 ? 100 : Math.round((walkableCharted / walkableTotal) * 100);
  }

  isFloodedHighTide() {
    return this.tide >= 45;
  }

  getUndertowLevel() {
    const depth = this.deadEndDepths[this.player.y]?.[this.player.x] ?? 0;
    if (depth === 1) return 1.0;
    if (depth === 2) return 0.72;
    if (depth === 3) return 0.42;
    return 0;
  }

  getCollectedKeysCount() {
    return this.maze.keys.filter((k) => k.collected).length;
  }

  isExitUnlocked() {
    return this.getCollectedKeysCount() >= this.maze.keys.length;
  }

  queueDirection(dx, dy) {
    if (this.finished || this.failed) return;
    if (!this.started) this.beginRun();
    this.autoPath = [];
    if (this.moveProgress >= 1) {
      this.queuedDir = null;
      this.tryStep(dx, dy);
    } else {
      this.queuedDir = { dx, dy };
    }
  }

  setAutoPathTo(targetX, targetY) {
    if (this.finished || this.failed) return;
    if (!this.started) this.beginRun();
    if (targetX === this.player.x && targetY === this.player.y) return;

    // Restrict click-to-move to explored cells or immediate neighbors
    const dist = Math.abs(targetX - this.player.x) + Math.abs(targetY - this.player.y);
    if (dist > 1 && !this.explored.has(coordKey(targetX, targetY))) {
      this.showToast('Chart a room before gliding across it');
      return;
    }

    const { path } = computeShortestPath(
      this.grid,
      this.player.x,
      this.player.y,
      targetX,
      targetY,
      this.coralOpen,
    );
    if (path.length > 1) {
      this.autoPath = path.slice(1);
    } else {
      this.showToast('Route blocked — flip sluices or shatter sea glass');
    }
  }

  tryStep(dx, dy) {
    if (this.finished || this.failed) return false;
    this.facing = { dx, dy };
    const nx = this.player.x + dx;
    const ny = this.player.y + dy;

    if (!canEnterFrom(this.grid, this.player.x, this.player.y, nx, ny, this.coralOpen)) {
      const blockedTile = this.grid[ny]?.[nx];
      if (blockedTile === TILE_TYPES.BRITTLE_GLASS) {
        this.showToast('Press [1] or click the cyan glass to shatter shortcut');
      } else if (
        (blockedTile === TILE_TYPES.SLUICE_CORAL && !this.coralOpen) ||
        (blockedTile === TILE_TYPES.SLUICE_COBALT && this.coralOpen)
      ) {
        this.showToast('Gate sealed — press [2] to flip Brass Sluices');
      } else if (
        blockedTile === TILE_TYPES.CURRENT_N ||
        blockedTile === TILE_TYPES.CURRENT_E ||
        blockedTile === TILE_TYPES.CURRENT_S ||
        blockedTile === TILE_TYPES.CURRENT_W
      ) {
        this.showToast('One-way current flows against you here');
      }
      return false;
    }

    const prev = { x: this.player.x, y: this.player.y };
    const nextKey = coordKey(nx, ny);
    const wasVisited = this.visited.has(nextKey);

    this.moveFrom = prev;
    this.player = { x: nx, y: ny };
    this.moveProgress = 0;

    const tile = this.grid[ny][nx];
    const inFlood = tile === TILE_TYPES.FLOOD_BASIN && this.isFloodedHighTide();
    this.moveDuration = inFlood ? 0.21 : 0.125;

    this.steps++;
    let tideStep = this.wingConfig.tidePerStep + (inFlood ? 1.4 : 0);

    if (wasVisited) {
      this.backtracks++;
      tideStep += this.wingConfig.backtrackSurge;
      this.trailSegments.push({ from: prev, to: { x: nx, y: ny }, backtrack: true });
      this.ripples.push({ x: nx, y: ny, timer: 0.7, maxTimer: 0.7, color: 'coral' });
    } else {
      this.visited.add(nextKey);
      this.trailSegments.push({ from: prev, to: { x: nx, y: ny }, backtrack: false });
    }

    this.tide = Math.min(100, this.tide + tideStep);
    this.peakTide = Math.max(this.peakTide, this.tide);

    this.sound.playStep(inFlood);
    this.revealAroundPlayer();

    // Dead end warning audio + ripple cue
    const depth = this.deadEndDepths[ny][nx];
    if (depth > 0 && depth <= 2 && this.echoCooldown <= 0) {
      this.sound.playDeadEndEcho();
      this.echoCooldown = 1.1;
      this.ripples.push({ x: nx, y: ny, timer: 0.9, maxTimer: 0.9, color: 'amber' });
      if (depth === 1) {
        this.flaggedDeadEnds.add(nextKey);
      }
    }

    // Check Sun-Seal Key collection
    for (const k of this.maze.keys) {
      if (!k.collected && k.x === nx && k.y === ny) {
        k.collected = true;
        this.spawnGoldParticles(nx, ny, 22);
        this.sound.playKeyPickup();
        this.tide = Math.max(8, this.tide - 6);
        this.showToast(
          this.isExitUnlocked()
            ? 'Sun-Seal Keys complete — Lighthouse Spire UNSEALED!'
            : `Collected Sun Seal (${this.getCollectedKeysCount()}/${this.maze.keys.length})`,
        );
      }
    }

    // Check Lighthouse Exit
    if (nx === this.maze.exit.x && ny === this.maze.exit.y) {
      if (this.isExitUnlocked()) {
        this.completeWing();
      } else {
        const rem = this.maze.keys.length - this.getCollectedKeysCount();
        this.showToast(`Lighthouse sealed — recover ${rem} more Sun Seal${rem > 1 ? 's' : ''}`);
      }
    }

    if (!this.finished && this.tide >= 100) {
      this.failWing();
    }

    return true;
  }

  completeWing() {
    this.finished = true;
    this.autoPath = [];
    this.spawnGoldParticles(this.maze.exit.x, this.maze.exit.y, 38);
    this.sound.playVictoryFanfare();
    this.revealAllOnFinish();
  }

  failWing() {
    this.failed = true;
    this.autoPath = [];
    this.showToast('High Tide breached the labyrinth! Press Reset to retry.');
  }

  revealAllOnFinish() {
    for (let y = 0; y < this.maze.rows; y++) {
      for (let x = 0; x < this.maze.cols; x++) {
        this.explored.add(coordKey(x, y));
      }
    }
  }

  computeResultSummary() {
    const chartedPct = this.getChartPercent();
    const timeDiff = Math.max(0, this.wingConfig.parSeconds - this.elapsed);
    const rawScore = Math.max(
      120,
      Math.round(
        SCORING.baseClear +
          timeDiff * SCORING.parBonusPerSec +
          this.shortcutsBreached * SCORING.shortcutBonus +
          chartedPct * SCORING.chartedBonus -
          this.backtracks * SCORING.backtrackPenalty -
          this.wardenAlerts * SCORING.wardenAlertPenalty,
      ),
    );

    let rank = 'C';
    if (
      this.elapsed <= this.wingConfig.parSeconds &&
      this.backtracks <= 3 &&
      this.wardenAlerts === 0 &&
      this.peakTide < 65
    ) {
      rank = 'S';
    } else if (this.elapsed <= this.wingConfig.parSeconds * 1.3 && this.backtracks <= 7) {
      rank = 'A';
    } else if (this.elapsed <= this.wingConfig.parSeconds * 1.75) {
      rank = 'B';
    }

    const optLen = Math.max(1, this.maze.optimalPath.length - 1);
    const efficiency = Math.min(100, Math.round((optLen / Math.max(optLen, this.steps)) * 100));

    return {
      rank,
      score: rawScore,
      chartedPct,
      efficiency,
      peakTide: Math.round(this.peakTide),
      wardenAlerts: this.wardenAlerts,
      wardenCount: this.wardens.length,
    };
  }

  spawnGlassParticles(tileX, tileY, count = 16) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 1.4 + Math.random() * 2.8;
      this.particles.push({
        x: tileX + 0.5,
        y: tileY + 0.5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        size: 3 + Math.random() * 4,
        color: i % 3 === 0 ? '#d8fbff' : '#24cee0',
      });
    }
  }

  spawnGoldParticles(tileX, tileY, count = 24) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 1.1 + Math.random() * 3.1;
      this.particles.push({
        x: tileX + 0.5,
        y: tileY + 0.5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.65 + Math.random() * 0.45,
        maxLife: 1.1,
        size: 3 + Math.random() * 4,
        color: i % 2 === 0 ? '#ffe58f' : '#f4b942',
      });
    }
  }

  spawnSluiceRipples() {
    for (const g of this.maze.sluiceGates) {
      this.ripples.push({
        x: g.x,
        y: g.y,
        timer: 0.85,
        maxTimer: 0.85,
        color: g.type === TILE_TYPES.SLUICE_CORAL ? 'coral' : 'cobalt',
      });
    }
  }

  update(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) this.toastText = '';
    }
    if (this.echoCooldown > 0) {
      this.echoCooldown = Math.max(0, this.echoCooldown - dt);
    }
    if (this.wardenCooldown > 0) {
      this.wardenCooldown = Math.max(0, this.wardenCooldown - dt);
    }

    updateWardens(this, dt);

    if (this.activePing) {
      this.activePing.timer = Math.max(0, this.activePing.timer - dt);
      if (this.activePing.timer === 0) this.activePing = null;
    }

    // Update particles & ripples
    this.particles = this.particles.filter((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      return p.life > 0;
    });

    this.ripples = this.ripples.filter((r) => {
      r.timer -= dt;
      return r.timer > 0;
    });

    if (this.started && !this.finished && !this.failed) {
      this.elapsed += dt;
      this.tide = Math.min(100, this.tide + this.wingConfig.tideRatePerSec * dt);
      this.peakTide = Math.max(this.peakTide, this.tide);
      if (this.tide >= 100) {
        this.failWing();
      }
    }

    // Smooth step interpolation
    if (this.moveProgress < 1) {
      this.moveProgress = Math.min(1, this.moveProgress + dt / this.moveDuration);
      const t = 1 - Math.pow(1 - this.moveProgress, 2);
      this.visualPos.x = this.moveFrom.x + (this.player.x - this.moveFrom.x) * t;
      this.visualPos.y = this.moveFrom.y + (this.player.y - this.moveFrom.y) * t;
    } else {
      this.visualPos.x = this.player.x;
      this.visualPos.y = this.player.y;

      if (!this.finished && !this.failed) {
        if (this.queuedDir) {
          const { dx, dy } = this.queuedDir;
          this.queuedDir = null;
          this.tryStep(dx, dy);
        } else if (this.autoPath.length > 0) {
          const next = this.autoPath.shift();
          const dx = next.x - this.player.x;
          const dy = next.y - this.player.y;
          if (!this.tryStep(dx, dy)) {
            this.autoPath = [];
          }
        } else if (this.heldDir) {
          this.tryStep(this.heldDir.dx, this.heldDir.dy);
        }
      }
    }
  }
}
