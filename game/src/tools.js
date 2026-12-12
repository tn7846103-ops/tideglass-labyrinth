import { SCORING, TILE_TYPES } from './config.js';
import { computeShortestPath, coordKey } from './mazeGenerator.js';

const NEIGHBOR_DIRS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

/**
 * Returns the nearest adjacent unshattered brittle sea-glass wall if present.
 */
export function findAdjacentBrittleWall(sim, preferDir = null) {
  const { x, y } = sim.player;
  if (preferDir) {
    const tx = x + preferDir.dx;
    const ty = y + preferDir.dy;
    if (sim.grid[ty]?.[tx] === TILE_TYPES.BRITTLE_GLASS) {
      return { x: tx, y: ty };
    }
  }
  for (const dir of NEIGHBOR_DIRS) {
    const tx = x + dir.dx;
    const ty = y + dir.dy;
    if (sim.grid[ty]?.[tx] === TILE_TYPES.BRITTLE_GLASS) {
      return { x: tx, y: ty };
    }
  }
  return null;
}

/**
 * Shatters an adjacent brittle sea-glass wall into an open floor corridor.
 */
export function useGlassbreakerChisel(sim, targetCoord = null) {
  if (sim.finished || sim.failed) return false;
  if (sim.chiselCharges <= 0) {
    sim.showToast('No Glassbreaker Chisels remaining');
    return false;
  }

  const target = targetCoord ?? findAdjacentBrittleWall(sim, sim.facing);
  if (!target || sim.grid[target.y]?.[target.x] !== TILE_TYPES.BRITTLE_GLASS) {
    sim.showToast('Stand beside a cyan sea-glass wall to shatter it');
    return false;
  }

  const dist = Math.abs(target.x - sim.player.x) + Math.abs(target.y - sim.player.y);
  if (dist !== 1) {
    sim.showToast('Move adjacent to that sea-glass wall first');
    return false;
  }

  sim.grid[target.y][target.x] = TILE_TYPES.FLOOR;
  sim.chiselCharges--;
  sim.shortcutsBreached++;
  sim.explored.add(coordKey(target.x, target.y));

  const wallMeta = sim.maze.brittleWalls.find(
    (w) => w.x === target.x && w.y === target.y,
  );
  if (wallMeta) {
    wallMeta.shattered = true;
  }

  sim.refreshDeadEndDepths();
  sim.spawnGlassParticles(target.x, target.y, 18);
  sim.sound.playChiselShatter();
  sim.showToast('Sea-glass wall shattered — shortcut opened!');
  return true;
}

/**
 * Flips all Coral and Cobalt brass sluice gates across the active wing.
 */
export function toggleSluiceValves(sim) {
  if (sim.finished || sim.failed) return false;
  if (sim.maze.sluiceGates.length === 0) {
    sim.showToast('No brass sluice gates in this wing');
    return false;
  }

  const standingTile = sim.grid[sim.player.y][sim.player.x];
  if (standingTile === TILE_TYPES.SLUICE_CORAL || standingTile === TILE_TYPES.SLUICE_COBALT) {
    sim.showToast('Step off the sluice gate before flipping the valve');
    return false;
  }

  sim.coralOpen = !sim.coralOpen;
  sim.tide = Math.min(100, sim.tide + SCORING.sluiceTideCost);
  sim.sluiceFlips++;
  sim.sound.playSluiceToggle(sim.coralOpen);
  sim.spawnSluiceRipples();
  sim.showToast(
    sim.coralOpen
      ? 'Sluice Valve flipped: Coral Gates OPEN · Cobalt SEALED'
      : 'Sluice Valve flipped: Cobalt Gates OPEN · Coral SEALED',
  );
  return true;
}

/**
 * Sweeps a Prism Ping wave that uncovers nearby chart tiles, detects dead ends,
 * and computes a temporary guiding vector toward the next objective.
 */
export function firePrismPing(sim) {
  if (sim.finished || sim.failed) return false;
  if (sim.pingCharges <= 0) {
    sim.showToast('No Prism Pings remaining');
    return false;
  }

  sim.pingCharges--;
  sim.pingsUsed++;
  const px = sim.player.x;
  const py = sim.player.y;
  const radius = SCORING.pingRevealRadius;

  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius + 1) continue;
      const tx = px + dx;
      const ty = py + dy;
      if (tx < 0 || ty < 0 || tx >= sim.maze.cols || ty >= sim.maze.rows) continue;
      sim.explored.add(coordKey(tx, ty));
      if (sim.deadEndDepths[ty][tx] === 1) {
        sim.flaggedDeadEnds.add(coordKey(tx, ty));
      }
    }
  }

  // Pick nearest uncollected key or the unlocked exit as refraction target
  const nextKey = sim.maze.keys.find((k) => !k.collected);
  const goal = nextKey ?? sim.maze.exit;
  const { path } = computeShortestPath(sim.grid, px, py, goal.x, goal.y, sim.coralOpen);

  sim.activePing = {
    x: px,
    y: py,
    timer: 3.4,
    maxTimer: 3.4,
    radius,
    guidePath: path.slice(0, 8),
    goal,
  };

  sim.sound.playPrismPing();
  sim.showToast(
    nextKey
      ? 'Prism Ping charted nearby rooms & refracted toward a Sun Seal!'
      : 'Prism Ping charted nearby rooms & refracted toward the Lighthouse!',
  );
  return true;
}
