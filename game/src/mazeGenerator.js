import { TILE_TYPES } from './config.js';
import { createRng, hashSeed, shuffleInPlace } from './prng.js';

const CARDINALS = [
  { dx: 0, dy: -1, dir: 'N', tile: TILE_TYPES.CURRENT_N },
  { dx: 1, dy: 0, dir: 'E', tile: TILE_TYPES.CURRENT_E },
  { dx: 0, dy: 1, dir: 'S', tile: TILE_TYPES.CURRENT_S },
  { dx: -1, dy: 0, dir: 'W', tile: TILE_TYPES.CURRENT_W },
];

export function coordKey(x, y) {
  return `${x},${y}`;
}

export function isWalkableTile(tile, coralOpen = true, allowAllSluices = false) {
  if (tile === TILE_TYPES.WALL || tile === TILE_TYPES.BRITTLE_GLASS) return false;
  if (allowAllSluices) return true;
  if (tile === TILE_TYPES.SLUICE_CORAL) return coralOpen;
  if (tile === TILE_TYPES.SLUICE_COBALT) return !coralOpen;
  return true;
}

export function canEnterFrom(grid, fromX, fromY, toX, toY, coralOpen, allowAllSluices = false) {
  const rows = grid.length;
  const cols = grid[0].length;
  if (toX < 0 || toY < 0 || toX >= cols || toY >= rows) return false;
  const tile = grid[toY][toX];
  if (!isWalkableTile(tile, coralOpen, allowAllSluices)) return false;

  const dx = toX - fromX;
  const dy = toY - fromY;
  if (tile === TILE_TYPES.CURRENT_N && !(dx === 0 && dy === -1)) return false;
  if (tile === TILE_TYPES.CURRENT_E && !(dx === 1 && dy === 0)) return false;
  if (tile === TILE_TYPES.CURRENT_S && !(dx === 0 && dy === 1)) return false;
  if (tile === TILE_TYPES.CURRENT_W && !(dx === -1 && dy === 0)) return false;
  return true;
}

/**
 * Unweighted BFS distance and parent map from (startX, startY) over static floor tiles.
 */
export function computeShortestPath(grid, startX, startY, goalX, goalY, coralOpen = true, allowAllSluices = false) {
  const rows = grid.length;
  const cols = grid[0].length;
  const dist = Array.from({ length: rows }, () => new Int32Array(cols).fill(-1));
  const parent = Array.from({ length: rows }, () => new Array(cols).fill(null));
  const queue = [{ x: startX, y: startY }];
  let head = 0;
  dist[startY][startX] = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    if (goalX !== undefined && cur.x === goalX && cur.y === goalY) break;

    for (const step of CARDINALS) {
      const nx = cur.x + step.dx;
      const ny = cur.y + step.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (dist[ny][nx] !== -1) continue;
      if (!canEnterFrom(grid, cur.x, cur.y, nx, ny, coralOpen, allowAllSluices)) continue;
      dist[ny][nx] = dist[cur.y][cur.x] + 1;
      parent[ny][nx] = cur;
      queue.push({ x: nx, y: ny });
    }
  }

  let path = [];
  if (goalX !== undefined && goalY !== undefined && dist[goalY]?.[goalX] >= 0) {
    let trace = { x: goalX, y: goalY };
    while (trace) {
      path.push(trace);
      trace = parent[trace.y][trace.x];
    }
    path.reverse();
  }

  return { dist, parent, path };
}

/**
 * Verifies full state-space solvability across keys, sluice toggles, and one-way currents
 * without requiring any consumable Glassbreaker Chisel.
 */
function verifyWingSolvable(grid, start, keys, exit) {
  const rows = grid.length;
  const cols = grid[0].length;
  const fullMask = (1 << keys.length) - 1;
  const keyLookup = new Map();
  keys.forEach((k, idx) => keyLookup.set(coordKey(k.x, k.y), idx));

  const visited = new Set();
  const queue = [];

  const encode = (x, y, coralOpen, mask) => `${x},${y},${coralOpen ? 1 : 0},${mask}`;
  const startKey = encode(start.x, start.y, true, 0);
  visited.add(startKey);
  queue.push({ x: start.x, y: start.y, coralOpen: true, mask: 0 });

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.x === exit.x && cur.y === exit.y && cur.mask === fullMask) {
      return true;
    }

    // Option 1: toggle sluice valve unless standing on a sluice tile
    const standingTile = grid[cur.y][cur.x];
    if (standingTile !== TILE_TYPES.SLUICE_CORAL && standingTile !== TILE_TYPES.SLUICE_COBALT) {
      const flipped = !cur.coralOpen;
      const flipCode = encode(cur.x, cur.y, flipped, cur.mask);
      if (!visited.has(flipCode)) {
        visited.add(flipCode);
        queue.push({ x: cur.x, y: cur.y, coralOpen: flipped, mask: cur.mask });
      }
    }

    // Option 2: move to adjacent walkable tile
    for (const step of CARDINALS) {
      const nx = cur.x + step.dx;
      const ny = cur.y + step.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!canEnterFrom(grid, cur.x, cur.y, nx, ny, cur.coralOpen)) continue;

      let nextMask = cur.mask;
      const kIdx = keyLookup.get(coordKey(nx, ny));
      if (kIdx !== undefined) {
        nextMask |= 1 << kIdx;
      }

      const nextCode = encode(nx, ny, cur.coralOpen, nextMask);
      if (!visited.has(nextCode)) {
        visited.add(nextCode);
        queue.push({ x: nx, y: ny, coralOpen: cur.coralOpen, mask: nextMask });
      }
    }
  }

  return false;
}

/**
 * Places cyan brittle sea-glass walls where breaking them bridges paths
 * separated by a meaningful detour (>= 6 tiles).
 */
export function placeBrittleShortcuts(grid, count, protectedSet, rng) {
  const rows = grid.length;
  const cols = grid[0].length;
  const candidates = [];

  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== TILE_TYPES.WALL) continue;
      if (protectedSet.has(coordKey(x, y))) continue;

      const horizOpen =
        grid[y][x - 1] === TILE_TYPES.FLOOR &&
        grid[y][x + 1] === TILE_TYPES.FLOOR &&
        grid[y - 1][x] === TILE_TYPES.WALL &&
        grid[y + 1][x] === TILE_TYPES.WALL;

      const vertOpen =
        grid[y - 1][x] === TILE_TYPES.FLOOR &&
        grid[y + 1][x] === TILE_TYPES.FLOOR &&
        grid[y][x - 1] === TILE_TYPES.WALL &&
        grid[y][x + 1] === TILE_TYPES.WALL;

      if (!horizOpen && !vertOpen) continue;

      const a = horizOpen ? { x: x - 1, y } : { x, y: y - 1 };
      const b = horizOpen ? { x: x + 1, y } : { x, y: y + 1 };
      const { dist } = computeShortestPath(grid, a.x, a.y, b.x, b.y, true);
      const detour = dist[b.y][b.x];
      if (detour >= 6) {
        candidates.push({ x, y, detour });
      }
    }
  }

  candidates.sort((a, b) => b.detour - a.detour);
  const pool = candidates.slice(0, Math.max(count * 3, 6));
  shuffleInPlace(pool, rng);

  const placed = [];
  for (const cand of pool) {
    if (placed.length >= count) break;
    const tooClose = placed.some(
      (p) => Math.abs(p.x - cand.x) + Math.abs(p.y - cand.y) <= 3,
    );
    if (tooClose) continue;
    grid[cand.y][cand.x] = TILE_TYPES.BRITTLE_GLASS;
    placed.push({ x: cand.x, y: cand.y, detour: cand.detour, shattered: false });
  }
  return placed;
}

/**
 * Places alternating Coral and Cobalt sluice gates across straight corridor throats,
 * guaranteeing full state-space solvability.
 */
export function placeSluiceNetwork(grid, pairs, start, keys, exit, protectedSet, rng) {
  if (pairs <= 0) return [];
  const rows = grid.length;
  const cols = grid[0].length;
  const corridors = [];

  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== TILE_TYPES.FLOOR) continue;
      if (protectedSet.has(coordKey(x, y))) continue;
      const horizThroat =
        grid[y][x - 1] === TILE_TYPES.FLOOR &&
        grid[y][x + 1] === TILE_TYPES.FLOOR &&
        grid[y - 1][x] === TILE_TYPES.WALL &&
        grid[y + 1][x] === TILE_TYPES.WALL;
      const vertThroat =
        grid[y - 1][x] === TILE_TYPES.FLOOR &&
        grid[y + 1][x] === TILE_TYPES.FLOOR &&
        grid[y][x - 1] === TILE_TYPES.WALL &&
        grid[y][x + 1] === TILE_TYPES.WALL;
      if (horizThroat || vertThroat) {
        corridors.push({ x, y });
      }
    }
  }

  shuffleInPlace(corridors, rng);
  const gates = [];
  const wantTotal = pairs * 2;

  for (const spot of corridors) {
    if (gates.length >= wantTotal) break;
    const nearExisting = gates.some(
      (g) => Math.abs(g.x - spot.x) + Math.abs(g.y - spot.y) <= 2,
    );
    if (nearExisting) continue;

    const tileType =
      gates.length % 2 === 0 ? TILE_TYPES.SLUICE_CORAL : TILE_TYPES.SLUICE_COBALT;
    grid[spot.y][spot.x] = tileType;

    if (verifyWingSolvable(grid, start, keys, exit)) {
      gates.push({ x: spot.x, y: spot.y, type: tileType });
      protectedSet.add(coordKey(spot.x, spot.y));
    } else {
      grid[spot.y][spot.x] = TILE_TYPES.FLOOR;
    }
  }

  return gates;
}

/**
 * Places directional one-way mosaic currents along valid path directions.
 */
function placeOneWayCurrents(grid, count, start, keys, exit, protectedSet, rng) {
  if (count <= 0) return [];
  const rows = grid.length;
  const cols = grid[0].length;
  const candidates = [];

  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== TILE_TYPES.FLOOR) continue;
      if (protectedSet.has(coordKey(x, y))) continue;

      const horiz =
        grid[y][x - 1] !== TILE_TYPES.WALL &&
        grid[y][x + 1] !== TILE_TYPES.WALL &&
        grid[y - 1][x] === TILE_TYPES.WALL &&
        grid[y + 1][x] === TILE_TYPES.WALL;
      const vert =
        grid[y - 1][x] !== TILE_TYPES.WALL &&
        grid[y + 1][x] !== TILE_TYPES.WALL &&
        grid[y][x - 1] === TILE_TYPES.WALL &&
        grid[y][x + 1] === TILE_TYPES.WALL;

      if (horiz) {
        candidates.push({ x, y, tile: rng.next() < 0.5 ? TILE_TYPES.CURRENT_E : TILE_TYPES.CURRENT_W });
      } else if (vert) {
        candidates.push({ x, y, tile: rng.next() < 0.5 ? TILE_TYPES.CURRENT_S : TILE_TYPES.CURRENT_N });
      }
    }
  }

  shuffleInPlace(candidates, rng);
  const placed = [];

  for (const cand of candidates) {
    if (placed.length >= count) break;
    const tooClose = placed.some(
      (p) => Math.abs(p.x - cand.x) + Math.abs(p.y - cand.y) <= 2,
    );
    if (tooClose) continue;

    grid[cand.y][cand.x] = cand.tile;
    if (verifyWingSolvable(grid, start, keys, exit)) {
      placed.push(cand);
      protectedSet.add(coordKey(cand.x, cand.y));
    } else {
      grid[cand.y][cand.x] = TILE_TYPES.FLOOR;
    }
  }

  return placed;
}

/**
 * Computes dead-end branch depths by iteratively peeling leaf floor tiles,
 * preserving start, key, and exit anchor cells as open junctions.
 */
export function computeDeadEndDepths(grid, anchors) {
  const rows = grid.length;
  const cols = grid[0].length;
  const anchorSet = new Set(anchors.map((a) => coordKey(a.x, a.y)));
  const depths = Array.from({ length: rows }, () => new Int32Array(cols));
  const degree = Array.from({ length: rows }, () => new Int32Array(cols));
  const peeled = Array.from({ length: rows }, () => new Uint8Array(cols));

  const isPassable = (x, y) => {
    const t = grid[y]?.[x];
    return t !== undefined && t !== TILE_TYPES.WALL && t !== TILE_TYPES.BRITTLE_GLASS;
  };

  let frontier = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (!isPassable(x, y)) continue;
      let deg = 0;
      for (const s of CARDINALS) {
        if (isPassable(x + s.dx, y + s.dy)) deg++;
      }
      degree[y][x] = deg;
      if (deg <= 1 && !anchorSet.has(coordKey(x, y))) {
        frontier.push({ x, y });
      }
    }
  }

  let level = 1;
  while (frontier.length > 0 && level <= 5) {
    const nextFrontier = [];
    for (const cell of frontier) {
      if (peeled[cell.y][cell.x]) continue;
      peeled[cell.y][cell.x] = 1;
      depths[cell.y][cell.x] = level;

      for (const s of CARDINALS) {
        const nx = cell.x + s.dx;
        const ny = cell.y + s.dy;
        if (!isPassable(nx, ny) || peeled[ny][nx]) continue;
        if (anchorSet.has(coordKey(nx, ny))) continue;
        degree[ny][nx]--;
        if (degree[ny][nx] === 1) {
          nextFrontier.push({ x: nx, y: ny });
        }
      }
    }
    frontier = nextFrontier;
    level++;
  }

  return depths;
}

/**
 * Generates a complete, guaranteed-solvable Wing maze layout with keys,
 * exit spire, brittle sea-glass walls, sluice gates, flood basins, and one-way currents.
 */
export function generateWingMaze(wingConfig, seedToken = 1) {
  const { cols, rows } = wingConfig;
  const seed = hashSeed(wingConfig.index, seedToken);
  const rng = createRng(seed);

  const grid = Array.from({ length: rows }, () => new Int32Array(cols).fill(TILE_TYPES.WALL));
  const start = { x: 1, y: 1 };
  grid[start.y][start.x] = TILE_TYPES.FLOOR;

  // Iterative randomized backtracker on odd coordinates
  const stack = [start];
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const dirs = shuffleInPlace([...CARDINALS], rng);
    let carved = false;

    for (const d of dirs) {
      const nx = cur.x + d.dx * 2;
      const ny = cur.y + d.dy * 2;
      if (nx <= 0 || ny <= 0 || nx >= cols - 1 || ny >= rows - 1) continue;
      if (grid[ny][nx] !== TILE_TYPES.WALL) continue;
      grid[cur.y + d.dy][cur.x + d.dx] = TILE_TYPES.FLOOR;
      grid[ny][nx] = TILE_TYPES.FLOOR;
      stack.push({ x: nx, y: ny });
      carved = true;
      break;
    }

    if (!carved) {
      stack.pop();
    }
  }

  // Subtle braiding on some dead ends so routes remain tactile and multi-pathed
  for (let y = 1; y < rows - 1; y += 2) {
    for (let x = 1; x < cols - 1; x += 2) {
      const openNeighbors = [];
      const wallNeighbors = [];
      for (const d of CARDINALS) {
        const wx = x + d.dx;
        const wy = y + d.dy;
        const tx = x + d.dx * 2;
        const ty = y + d.dy * 2;
        if (tx <= 0 || ty <= 0 || tx >= cols - 1 || ty >= rows - 1) continue;
        if (grid[wy][wx] === TILE_TYPES.FLOOR) {
          openNeighbors.push(d);
        } else if (grid[wy][wx] === TILE_TYPES.WALL && grid[ty][tx] === TILE_TYPES.FLOOR) {
          wallNeighbors.push({ wx, wy });
        }
      }
      if (openNeighbors.length === 1 && wallNeighbors.length > 0 && rng.next() < wingConfig.braidChance) {
        const pick = rng.pick(wallNeighbors);
        grid[pick.wy][pick.wx] = TILE_TYPES.FLOOR;
      }
    }
  }

  // Pick Exit Spire at max distance in outer half of maze
  const { dist: fromStart } = computeShortestPath(grid, start.x, start.y, undefined, undefined, true);
  let exit = { x: cols - 2, y: rows - 2 };
  let bestExitScore = -1;
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== TILE_TYPES.FLOOR) continue;
      const d = fromStart[y][x];
      if (d < 0) continue;
      const quadrantBonus = x >= Math.floor(cols / 2) && y >= Math.floor(rows / 2) ? 6 : 0;
      const score = d + quadrantBonus;
      if (score > bestExitScore) {
        bestExitScore = score;
        exit = { x, y };
      }
    }
  }

  // Place Sun-Seal Keys away from start & exit
  const { dist: fromExit } = computeShortestPath(grid, exit.x, exit.y, undefined, undefined, true);
  const keyCandidates = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== TILE_TYPES.FLOOR) continue;
      if ((x === start.x && y === start.y) || (x === exit.x && y === exit.y)) continue;
      const dStart = fromStart[y][x];
      const dExit = fromExit[y][x];
      if (dStart < 5 || dExit < 5) continue;
      let deg = 0;
      for (const s of CARDINALS) {
        if (grid[y + s.dy][x + s.dx] === TILE_TYPES.FLOOR) deg++;
      }
      const chamberBonus = deg === 1 ? 8 : 0;
      keyCandidates.push({ x, y, score: Math.min(dStart, dExit) + chamberBonus });
    }
  }
  keyCandidates.sort((a, b) => b.score - a.score);

  const keys = [];
  for (const cand of keyCandidates) {
    if (keys.length >= wingConfig.keysRequired) break;
    const farEnough = keys.every(
      (k) => Math.abs(k.x - cand.x) + Math.abs(k.y - cand.y) >= 5,
    );
    if (farEnough) {
      keys.push({ id: keys.length, x: cand.x, y: cand.y, collected: false });
    }
  }

  const protectedSet = new Set([
    coordKey(start.x, start.y),
    coordKey(exit.x, exit.y),
    ...keys.map((k) => coordKey(k.x, k.y)),
  ]);

  // Add neighboring tiles around start & exit to protectedSet for clean gate framing
  for (const anchor of [start, exit]) {
    for (const s of CARDINALS) {
      protectedSet.add(coordKey(anchor.x + s.dx, anchor.y + s.dy));
    }
  }

  const brittleWalls = placeBrittleShortcuts(grid, wingConfig.brittleCount, protectedSet, rng);
  const sluiceGates = placeSluiceNetwork(
    grid,
    wingConfig.sluicePairs,
    start,
    keys,
    exit,
    protectedSet,
    rng,
  );
  const currents = placeOneWayCurrents(
    grid,
    wingConfig.oneWayCount,
    start,
    keys,
    exit,
    protectedSet,
    rng,
  );

  // Place Tidal Flood Basins on remaining open floor corridors
  const floodCandidates = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== TILE_TYPES.FLOOR) continue;
      if (protectedSet.has(coordKey(x, y))) continue;
      floodCandidates.push({ x, y });
    }
  }
  shuffleInPlace(floodCandidates, rng);
  const floodBasins = [];
  for (const basin of floodCandidates) {
    if (floodBasins.length >= wingConfig.floodBasins) break;
    grid[basin.y][basin.x] = TILE_TYPES.FLOOD_BASIN;
    floodBasins.push(basin);
  }

  const deadEndDepths = computeDeadEndDepths(grid, [start, exit, ...keys]);
  const { path: optimalPath } = computeShortestPath(
    grid,
    start.x,
    start.y,
    exit.x,
    exit.y,
    true,
    true,
  );

  return {
    seed,
    seedToken,
    cols,
    rows,
    grid,
    start,
    exit,
    keys,
    brittleWalls,
    sluiceGates,
    currents,
    floodBasins,
    deadEndDepths,
    optimalPath,
  };
}
