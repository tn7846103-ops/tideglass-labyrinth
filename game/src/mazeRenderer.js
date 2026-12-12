import { PALETTE, TILE_TYPES } from './config.js';
import { coordKey } from './mazeGenerator.js';

/**
 * Renders the sunlit coastal limestone labyrinth, beveled 2.5D sandstone walls,
 * sea-glass fractures, brass sluices, flooded basins, dead-end undertow cues,
 * and the rotating golden Lighthouse Exit Spire.
 */
export class MazeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layout = { tileSize: 40, offsetX: 0, offsetY: 0 };
  }

  resizeToDisplay() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(640, Math.round(rect.width * dpr));
    const h = Math.max(480, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    return dpr;
  }

  screenToTile(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / Math.max(1, rect.width);
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    const { tileSize, offsetX, offsetY } = this.layout;
    const tx = Math.floor((px - offsetX) / tileSize);
    const ty = Math.floor((py - offsetY) / tileSize);
    return { x: tx, y: ty };
  }

  render(sim, timeSec) {
    this.resizeToDisplay();
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const { cols, rows } = sim.maze;

    // Coastal sea backdrop
    const seaGrad = ctx.createLinearGradient(0, 0, W, H);
    seaGrad.addColorStop(0, '#14334f');
    seaGrad.addColorStop(1, '#0d2236');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle sunlit wave shimmer bands on outer sea border
    ctx.strokeStyle = 'rgba(130, 210, 232, 0.08)';
    ctx.lineWidth = 1.5;
    for (let y = 16; y < H; y += 34) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 24) {
        const waveY = y + Math.sin(x * 0.02 + timeSec * 1.2 + y) * 3;
        if (x === 0) ctx.moveTo(x, waveY);
        else ctx.lineTo(x, waveY);
      }
      ctx.stroke();
    }

    const pad = 22;
    const tileSize = Math.floor(Math.min((W - pad * 2) / cols, (H - pad * 2) / rows));
    const boardW = tileSize * cols;
    const boardH = tileSize * rows;
    const offsetX = Math.floor((W - boardW) / 2);
    const offsetY = Math.floor((H - boardH) / 2);
    this.layout = { tileSize, offsetX, offsetY };

    // Drop shadow under whole island platform
    ctx.fillStyle = 'rgba(5, 13, 22, 0.45)';
    ctx.beginPath();
    ctx.roundRect(offsetX + 6, offsetY + 8, boardW, boardH, 10);
    ctx.fill();

    // Pass 1: Walkable flagstones, flood basins, and one-way currents
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const tile = sim.grid[y][x];
        if (tile === TILE_TYPES.WALL || tile === TILE_TYPES.BRITTLE_GLASS) continue;
        const px = offsetX + x * tileSize;
        const py = offsetY + y * tileSize;
        const isChecked = (x + y) % 2 === 0;
        const isExplored = sim.explored.has(coordKey(x, y));

        ctx.fillStyle = isChecked ? PALETTE.floorLight : PALETTE.floorAlt;
        ctx.fillRect(px, py, tileSize, tileSize);

        // Subtle stone tile inlay
        ctx.strokeStyle = PALETTE.floorInlay;
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, tileSize - 1, tileSize - 1);

        // Flood basin visual
        if (tile === TILE_TYPES.FLOOD_BASIN) {
          this.drawFloodBasin(ctx, px, py, tileSize, sim.isFloodedHighTide(), timeSec);
        }

        // One-way current inlay arrows
        if (
          tile === TILE_TYPES.CURRENT_N ||
          tile === TILE_TYPES.CURRENT_E ||
          tile === TILE_TYPES.CURRENT_S ||
          tile === TILE_TYPES.CURRENT_W
        ) {
          this.drawCurrentTile(ctx, px, py, tileSize, tile, timeSec);
        }

        // Dead-end undertow proximity warning shimmer
        const deadDepth = sim.deadEndDepths[y]?.[x] ?? 0;
        if (deadDepth > 0 && deadDepth <= 2 && isExplored) {
          const pulse = 0.14 + 0.1 * Math.sin(timeSec * 4.5 + x + y);
          ctx.fillStyle =
            deadDepth === 1
              ? `rgba(231, 111, 81, ${pulse + 0.08})`
              : `rgba(244, 185, 66, ${pulse})`;
          ctx.fillRect(px + 2, py + 2, tileSize - 4, tileSize - 4);
        }

        // Soft mist over unexplored corridors so layout reads while charting state stays distinct
        if (!isExplored && !sim.finished) {
          ctx.fillStyle = 'rgba(20, 46, 72, 0.26)';
          ctx.fillRect(px, py, tileSize, tileSize);
        }
      }
    }

    // Pass 2: Breadcrumb trail painted lightly on stone floor
    this.drawFloorTrail(ctx, sim, tileSize, offsetX, offsetY);

    // Pass 3: Sluice gates (floor-embedded brass mechanisms)
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const tile = sim.grid[y][x];
        if (tile === TILE_TYPES.SLUICE_CORAL || tile === TILE_TYPES.SLUICE_COBALT) {
          const isCoral = tile === TILE_TYPES.SLUICE_CORAL;
          const open = isCoral ? sim.coralOpen : !sim.coralOpen;
          this.drawSluiceGate(
            ctx,
            offsetX + x * tileSize,
            offsetY + y * tileSize,
            tileSize,
            isCoral,
            open,
            timeSec,
          );
        }
      }
    }

    // Pass 4: 2.5D sandstone walls and brittle sea-glass shortcuts
    const bevel = Math.max(4, Math.round(tileSize * 0.16));
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const tile = sim.grid[y][x];
        const px = offsetX + x * tileSize;
        const py = offsetY + y * tileSize;
        if (tile === TILE_TYPES.WALL) {
          this.drawSandstoneWall(ctx, px, py, tileSize, bevel, sim.grid, x, y);
        } else if (tile === TILE_TYPES.BRITTLE_GLASS) {
          this.drawBrittleGlassWall(ctx, px, py, tileSize, timeSec);
        }
      }
    }

    // Pass 5: Start plinth, Sun-Seal Keys, Lighthouse Exit Spire
    this.drawStartAnchor(ctx, sim.maze.start, tileSize, offsetX, offsetY);
    for (const keyItem of sim.maze.keys) {
      if (!keyItem.collected) {
        this.drawSunSealKey(ctx, keyItem, tileSize, offsetX, offsetY, timeSec);
      }
    }
    this.drawLighthouseExit(
      ctx,
      sim.maze.exit,
      tileSize,
      offsetX,
      offsetY,
      sim.isExitUnlocked(),
      timeSec,
    );

    // Pass 6: Ripples, Prism Ping wave + guiding refraction arc, particles, and Player
    this.drawRipples(ctx, sim.ripples, tileSize, offsetX, offsetY);
    this.drawActivePing(ctx, sim.activePing, tileSize, offsetX, offsetY, timeSec);
    this.drawPlayer(ctx, sim, tileSize, offsetX, offsetY, timeSec);
    this.drawParticles(ctx, sim.particles, tileSize, offsetX, offsetY);
  }

  drawSandstoneWall(ctx, px, py, s, bevel, grid, x, y) {
    // Cast floor drop shadow southward if south cell is open
    const southOpen = grid[y + 1]?.[x] !== undefined && grid[y + 1][x] !== TILE_TYPES.WALL;
    if (southOpen) {
      ctx.fillStyle = 'rgba(20, 38, 56, 0.24)';
      ctx.fillRect(px + 2, py + s, s, Math.max(4, Math.round(s * 0.18)));
    }

    // Wall base face
    ctx.fillStyle = PALETTE.wallFace;
    ctx.fillRect(px, py, s, s);

    // Top sunlit bevel cap
    ctx.fillStyle = PALETTE.wallTop;
    ctx.fillRect(px, py, s, s - bevel);

    // Crisp sunlit top edge
    ctx.fillStyle = PALETTE.wallHighlight;
    ctx.fillRect(px + 1, py + 1, s - 2, Math.max(2, Math.round(bevel * 0.45)));

    // Architectural masonry border
    ctx.strokeStyle = PALETTE.wallOutline;
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
  }

  drawBrittleGlassWall(ctx, px, py, s, timeSec) {
    const glow = 0.55 + 0.25 * Math.sin(timeSec * 3.8);
    ctx.fillStyle = '#156b7d';
    ctx.fillRect(px, py, s, s);

    const glassGrad = ctx.createLinearGradient(px, py, px + s, py + s);
    glassGrad.addColorStop(0, '#58f0ff');
    glassGrad.addColorStop(0.5, PALETTE.brittleGlass);
    glassGrad.addColorStop(1, '#1094a8');
    ctx.fillStyle = glassGrad;
    ctx.fillRect(px + 2, py + 2, s - 4, s - 4);

    // Shimmering fracture lines
    ctx.strokeStyle = `rgba(232, 253, 255, ${glow + 0.2})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + s * 0.2, py + s * 0.2);
    ctx.lineTo(px + s * 0.52, py + s * 0.48);
    ctx.lineTo(px + s * 0.8, py + s * 0.28);
    ctx.moveTo(px + s * 0.52, py + s * 0.48);
    ctx.lineTo(px + s * 0.34, py + s * 0.82);
    ctx.moveTo(px + s * 0.52, py + s * 0.48);
    ctx.lineTo(px + s * 0.78, py + s * 0.78);
    ctx.stroke();

    ctx.strokeStyle = '#0c4857';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 1, py + 1, s - 2, s - 2);
  }

  drawSluiceGate(ctx, px, py, s, isCoral, open, timeSec) {
    const accent = isCoral ? PALETTE.coral : PALETTE.cobalt;
    const accentDark = isCoral ? '#9c371e' : '#1b4fa8';
    const cx = px + s / 2;
    const cy = py + s / 2;

    if (open) {
      // Open brass gate pillars recessed along edges with subtle channel tint
      ctx.fillStyle = isCoral ? 'rgba(231, 111, 81, 0.14)' : 'rgba(58, 134, 255, 0.14)';
      ctx.fillRect(px + 2, py + 2, s - 4, s - 4);
      ctx.fillStyle = accent;
      ctx.strokeStyle = accentDark;
      ctx.lineWidth = 1.2;
      const pSize = Math.max(5, Math.round(s * 0.18));
      ctx.fillRect(px + 2, py + 2, pSize, s - 4);
      ctx.fillRect(px + s - pSize - 2, py + 2, pSize, s - 4);
      ctx.strokeRect(px + 2, py + 2, pSize, s - 4);
      ctx.strokeRect(px + s - pSize - 2, py + 2, pSize, s - 4);
    } else {
      // Closed brass barrier with glowing lock seal
      ctx.fillStyle = '#243444';
      ctx.fillRect(px + 2, py + 2, s - 4, s - 4);
      ctx.strokeStyle = accentDark;
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, s - 4, s - 4);

      ctx.fillStyle = accent;
      const barH = Math.max(7, Math.round(s * 0.28));
      ctx.fillRect(px + 3, cy - barH / 2, s - 6, barH);
      ctx.strokeStyle = '#fff5dc';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.17 + Math.sin(timeSec * 3) * 0.6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawFloodBasin(ctx, px, py, s, flooded, timeSec) {
    if (flooded) {
      const ripple = 0.8 + 0.14 * Math.sin(timeSec * 3.5 + px * 0.1);
      ctx.fillStyle = `rgba(34, 158, 184, ${ripple})`;
      ctx.fillRect(px + 2, py + 2, s - 4, s - 4);
      ctx.strokeStyle = 'rgba(225, 252, 255, 0.85)';
      ctx.lineWidth = 1.6;
      const shift = Math.sin(timeSec * 2.8 + py * 0.08) * 2;
      ctx.beginPath();
      ctx.moveTo(px + s * 0.2, py + s * 0.38 + shift);
      ctx.quadraticCurveTo(px + s * 0.36, py + s * 0.28 + shift, px + s * 0.5, py + s * 0.38 + shift);
      ctx.quadraticCurveTo(px + s * 0.64, py + s * 0.48 + shift, px + s * 0.8, py + s * 0.38 + shift);
      ctx.moveTo(px + s * 0.24, py + s * 0.66 - shift);
      ctx.quadraticCurveTo(px + s * 0.4, py + s * 0.56 - shift, px + s * 0.54, py + s * 0.66 - shift);
      ctx.quadraticCurveTo(px + s * 0.68, py + s * 0.76 - shift, px + s * 0.8, py + s * 0.66 - shift);
      ctx.stroke();
    } else {
      ctx.fillStyle = PALETTE.floodDry;
      ctx.fillRect(px + 3, py + 3, s - 6, s - 6);
      ctx.strokeStyle = '#7ea8ad';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(px + 4, py + 4, s - 8, s - 8);
      ctx.strokeStyle = 'rgba(90, 140, 148, 0.45)';
      ctx.beginPath();
      ctx.moveTo(px + s * 0.26, py + s * 0.5);
      ctx.quadraticCurveTo(px + s * 0.5, py + s * 0.38, px + s * 0.74, py + s * 0.5);
      ctx.stroke();
    }
  }

  drawCurrentTile(ctx, px, py, s, tile, timeSec) {
    ctx.fillStyle = 'rgba(34, 178, 198, 0.24)';
    ctx.fillRect(px + 2, py + 2, s - 4, s - 4);
    const cx = px + s / 2;
    const cy = py + s / 2;
    const shift = ((timeSec * 1.6) % 1) * (s * 0.18) - s * 0.09;

    ctx.save();
    ctx.translate(cx, cy);
    if (tile === TILE_TYPES.CURRENT_E) ctx.rotate(0);
    if (tile === TILE_TYPES.CURRENT_S) ctx.rotate(Math.PI / 2);
    if (tile === TILE_TYPES.CURRENT_W) ctx.rotate(Math.PI);
    if (tile === TILE_TYPES.CURRENT_N) ctx.rotate(-Math.PI / 2);

    ctx.strokeStyle = '#127d91';
    ctx.lineWidth = Math.max(2, s * 0.08);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.2 + shift, -s * 0.18);
    ctx.lineTo(s * 0.08 + shift, 0);
    ctx.lineTo(-s * 0.2 + shift, s * 0.18);
    ctx.stroke();
    ctx.restore();
  }

  drawFloorTrail(ctx, sim, s, ox, oy) {
    if (sim.trailSegments.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2.5, s * 0.12);
    for (const seg of sim.trailSegments) {
      ctx.strokeStyle = seg.backtrack
        ? 'rgba(217, 84, 60, 0.45)'
        : 'rgba(28, 124, 140, 0.38)';
      ctx.beginPath();
      ctx.moveTo(ox + (seg.from.x + 0.5) * s, oy + (seg.from.y + 0.5) * s);
      ctx.lineTo(ox + (seg.to.x + 0.5) * s, oy + (seg.to.y + 0.5) * s);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawStartAnchor(ctx, start, s, ox, oy) {
    const cx = ox + (start.x + 0.5) * s;
    const cy = oy + (start.y + 0.5) * s;
    ctx.strokeStyle = '#2d6a7a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.28, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawSunSealKey(ctx, keyItem, s, ox, oy, timeSec) {
    const cx = ox + (keyItem.x + 0.5) * s;
    const cy = oy + (keyItem.y + 0.5) * s + Math.sin(timeSec * 3.4 + keyItem.id) * 2.2;
    const r = s * 0.26;

    // Warm golden aura
    const aura = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.56);
    aura.addColorStop(0, 'rgba(255, 224, 115, 0.85)');
    aura.addColorStop(1, 'rgba(244, 185, 66, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.56, 0, Math.PI * 2);
    ctx.fill();

    // Sunburst diamond seal
    ctx.fillStyle = PALETTE.gold;
    ctx.strokeStyle = '#243547';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI / 4) * i + timeSec * 0.9;
      const rad = i % 2 === 0 ? r * 1.15 : r * 0.58;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff9df';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  drawLighthouseExit(ctx, exit, s, ox, oy, unlocked, timeSec) {
    const cx = ox + (exit.x + 0.5) * s;
    const cy = oy + (exit.y + 0.5) * s;

    // Warm lighthouse beacon aura (soft amber when sealed, radiant rotating beams when unsealed)
    const auraRadius = unlocked ? s * 0.92 : s * 0.65;
    const aura = ctx.createRadialGradient(cx, cy, 2, cx, cy, auraRadius);
    aura.addColorStop(0, unlocked ? 'rgba(255, 229, 130, 0.85)' : 'rgba(244, 185, 66, 0.42)');
    aura.addColorStop(1, 'rgba(244, 185, 66, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, auraRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    if (unlocked) {
      ctx.rotate(timeSec * 1.1);
      for (let b = 0; b < 2; b++) {
        ctx.rotate(Math.PI);
        const beamGrad = ctx.createLinearGradient(0, 0, s * 2.1, 0);
        beamGrad.addColorStop(0, 'rgba(255, 229, 130, 0.78)');
        beamGrad.addColorStop(1, 'rgba(255, 229, 130, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(s * 2.1, -s * 0.52);
        ctx.lineTo(s * 2.1, s * 0.52);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    // Outer brass plinth ring
    ctx.fillStyle = unlocked ? PALETTE.gold : '#d7a84f';
    ctx.strokeStyle = PALETTE.wallOutline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.39, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Classic coastal vermilion lighthouse dome
    ctx.fillStyle = unlocked ? PALETTE.lighthouseRed : '#a64d3b';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.27, 0, Math.PI * 2);
    ctx.fill();

    // Radiant lantern core
    ctx.fillStyle = unlocked ? '#fff9d6' : '#ffe3a3';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.14 + (unlocked ? Math.sin(timeSec * 5) * 1.5 : 0), 0, Math.PI * 2);
    ctx.fill();

    // 4 crisp star-beacon ticks so the exit stands out unmistakably at any zoom
    ctx.strokeStyle = unlocked ? '#fff9d6' : '#f7d07a';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i + (unlocked ? timeSec * 0.8 : 0);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * s * 0.34, cy + Math.sin(a) * s * 0.34);
      ctx.lineTo(cx + Math.cos(a) * s * 0.48, cy + Math.sin(a) * s * 0.48);
      ctx.stroke();
    }
  }

  drawRipples(ctx, ripples, s, ox, oy) {
    for (const r of ripples) {
      const progress = 1 - r.timer / r.maxTimer;
      const cx = ox + (r.x + 0.5) * s;
      const cy = oy + (r.y + 0.5) * s;
      ctx.strokeStyle =
        r.color === 'cobalt'
          ? `rgba(58, 134, 255, ${1 - progress})`
          : r.color === 'amber'
            ? `rgba(244, 185, 66, ${1 - progress})`
            : `rgba(231, 111, 81, ${1 - progress})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, s * (0.25 + progress * 0.75), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawActivePing(ctx, ping, s, ox, oy, timeSec) {
    if (!ping) return;
    const progress = 1 - ping.timer / ping.maxTimer;
    const cx = ox + (ping.x + 0.5) * s;
    const cy = oy + (ping.y + 0.5) * s;

    if (progress < 0.45) {
      const waveProgress = progress / 0.45;
      ctx.strokeStyle = `rgba(36, 206, 224, ${1 - waveProgress})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, waveProgress * ping.radius * s, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Guiding golden-cyan refraction trail toward next objective
    if (ping.guidePath && ping.guidePath.length > 1) {
      const fade = Math.min(1, ping.timer / 1.2);
      ctx.save();
      ctx.strokeStyle = `rgba(29, 200, 219, ${0.82 * fade})`;
      ctx.lineWidth = Math.max(3, s * 0.14);
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = -timeSec * 28;
      ctx.beginPath();
      ping.guidePath.forEach((pt, idx) => {
        const px = ox + (pt.x + 0.5) * s;
        const py = oy + (pt.y + 0.5) * s;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }
  }

  drawPlayer(ctx, sim, s, ox, oy, timeSec) {
    const cx = ox + (sim.visualPos.x + 0.5) * s;
    const cy = oy + (sim.visualPos.y + 0.5) * s;
    const r = s * 0.31;

    // Soft explorer shadow
    ctx.fillStyle = 'rgba(13, 28, 44, 0.32)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.72, r * 0.85, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Navigator cloak body
    ctx.fillStyle = PALETTE.playerNavy;
    ctx.strokeStyle = PALETTE.playerTrim;
    ctx.lineWidth = Math.max(2, s * 0.08);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Compass visor pointing in facing direction
    const fx = sim.facing.dx * r * 0.52;
    const fy = sim.facing.dy * r * 0.52;
    ctx.fillStyle = '#53f3ff';
    ctx.beginPath();
    ctx.arc(cx + fx, cy + fy, r * 0.32 + Math.sin(timeSec * 5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  drawParticles(ctx, particles, s, ox, oy) {
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      const px = ox + p.x * s;
      const py = oy + p.y * s;
      ctx.fillRect(px - p.size / 2, py - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }
}
