import { SCORING, TILE_TYPES } from './config.js';
import { createRng, shuffleInPlace } from './prng.js';

const DIRS = [
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: -1 },
];

function isWardenWalkable(grid, x, y, coralOpen) {
  const tile = grid[y]?.[x];
  if (tile === undefined || tile === TILE_TYPES.WALL || tile === TILE_TYPES.BRITTLE_GLASS) {
    return false;
  }
  if (tile === TILE_TYPES.SLUICE_CORAL && !coralOpen) return false;
  if (tile === TILE_TYPES.SLUICE_COBALT && coralOpen) return false;
  return true;
}

/**
 * Spawns Clockwork Tide-Wardens on open corridor cells away from start and exit.
 */
export function spawnWingWardens(maze, wingConfig) {
  const count = wingConfig.wardenCount ?? 0;
  if (count <= 0) return [];

  const rng = createRng(maze.seed ^ 0x9e3779b9);
  const candidates = [];

  for (let y = 1; y < maze.rows - 1; y++) {
    for (let x = 1; x < maze.cols - 1; x++) {
      if (maze.grid[y][x] !== TILE_TYPES.FLOOR) continue;
      const distStart = Math.abs(x - maze.start.x) + Math.abs(y - maze.start.y);
      const distExit = Math.abs(x - maze.exit.x) + Math.abs(y - maze.exit.y);
      if (distStart < 6 || distExit < 3) continue;

      let deg = 0;
      for (const d of DIRS) {
        if (isWardenWalkable(maze.grid, x + d.dx, y + d.dy, true)) deg++;
      }
      if (deg >= 2) {
        candidates.push({ x, y, deg });
      }
    }
  }

  shuffleInPlace(candidates, rng);
  const wardens = [];

  for (const spot of candidates) {
    if (wardens.length >= count) break;
    const tooClose = wardens.some(
      (w) => Math.abs(w.x - spot.x) + Math.abs(w.y - spot.y) < 5,
    );
    if (tooClose) continue;

    const validDirs = DIRS.filter((d) =>
      isWardenWalkable(maze.grid, spot.x + d.dx, spot.y + d.dy, true),
    );
    const initialDir = validDirs[0] ?? { dx: 1, dy: 0 };

    wardens.push({
      id: wardens.length,
      x: spot.x,
      y: spot.y,
      fromX: spot.x,
      fromY: spot.y,
      visualX: spot.x,
      visualY: spot.y,
      dir: { ...initialDir },
      progress: 1,
      speed: 2.15 + wingConfig.index * 0.12,
      stunTimer: 0,
      visionRange: 3,
      visionTiles: [],
    });
  }

  return wardens;
}

function computeVisionTiles(grid, warden, coralOpen) {
  const tiles = [{ x: warden.x, y: warden.y }];
  for (let step = 1; step <= warden.visionRange; step++) {
    const tx = warden.x + warden.dir.dx * step;
    const ty = warden.y + warden.dir.dy * step;
    if (!isWardenWalkable(grid, tx, ty, coralOpen)) break;
    tiles.push({ x: tx, y: ty });
  }
  return tiles;
}

function pickNextDirection(grid, warden, coralOpen) {
  const forward = warden.dir;
  const reverse = { dx: -forward.dx, dy: -forward.dy };
  const options = DIRS.filter((d) =>
    isWardenWalkable(grid, warden.x + d.dx, warden.y + d.dy, coralOpen),
  );

  if (options.length === 0) return forward;

  // Prefer continuing forward, then perpendicular turns, reversing only at dead ends/gates
  const nonReverse = options.filter((d) => !(d.dx === reverse.dx && d.dy === reverse.dy));
  if (nonReverse.length === 0) return reverse;

  const canForward = nonReverse.find((d) => d.dx === forward.dx && d.dy === forward.dy);
  if (canForward && nonReverse.length === 1) return canForward;

  const idx = (warden.x * 7 + warden.y * 13 + warden.id * 3) % nonReverse.length;
  return canForward && idx === 0 ? canForward : nonReverse[idx];
}

/**
 * Advances patrolling Clockwork Tide-Wardens, refreshes vision cones,
 * and handles player detection surges.
 */
export function updateWardens(sim, dt) {
  if (!sim.wardens || sim.wardens.length === 0) return;

  for (const w of sim.wardens) {
    if (w.stunTimer > 0) {
      w.stunTimer = Math.max(0, w.stunTimer - dt);
    }

    if (w.progress < 1) {
      w.progress = Math.min(1, w.progress + dt * w.speed);
      w.visualX = w.fromX + (w.x - w.fromX) * w.progress;
      w.visualY = w.fromY + (w.y - w.fromY) * w.progress;
    } else if (sim.started && !sim.finished && !sim.failed && w.stunTimer <= 0) {
      const nextDir = pickNextDirection(sim.grid, w, sim.coralOpen);
      const nx = w.x + nextDir.dx;
      const ny = w.y + nextDir.dy;
      if (isWardenWalkable(sim.grid, nx, ny, sim.coralOpen)) {
        w.dir = { ...nextDir };
        w.fromX = w.x;
        w.fromY = w.y;
        w.x = nx;
        w.y = ny;
        w.progress = 0;
      }
    }

    w.visionTiles = computeVisionTiles(sim.grid, w, sim.coralOpen);

    if (
      sim.started &&
      !sim.finished &&
      !sim.failed &&
      w.stunTimer <= 0 &&
      sim.wardenCooldown <= 0
    ) {
      const spotted = w.visionTiles.some(
        (t) => t.x === sim.player.x && t.y === sim.player.y,
      );
      if (spotted) {
        w.stunTimer = 2.4;
        sim.wardenCooldown = 2.4;
        sim.wardenAlerts++;
        sim.tide = Math.min(100, sim.tide + SCORING.wardenSurge);
        sim.peakTide = Math.max(sim.peakTide, sim.tide);
        sim.ripples.push({
          x: sim.player.x,
          y: sim.player.y,
          timer: 0.9,
          maxTimer: 0.9,
          color: 'coral',
        });
        sim.sound.playWardenAlert();
        sim.showToast(`Clockwork Warden spotted you! +${SCORING.wardenSurge}% Tide Surge`);
        if (sim.tide >= 100) {
          sim.failWing();
        }
      }
    }
  }
}
