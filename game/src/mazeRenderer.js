import { PALETTE, TILE_TYPES } from './config.js';
import { coordKey } from './mazeGenerator.js';
import { createProceduralTextures } from './textures.js';

/**
 * Renders the sunlit coastal limestone labyrinth with connected 2.5D sandstone masonry,
 * procedural travertine textures, cast corridor shadows, Clockwork Tide-Wardens,
 * faceted sea-glass shortcuts, brass sluices, and the rotating Lighthouse Exit Spire.
 */
export class MazeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layout = { tileSize: 40, offsetX: 0, offsetY: 0 };
    this.textures = createProceduralTextures(this.ctx);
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
    return {
      x: Math.floor((px - offsetX) / tileSize),
      y: Math.floor((py - offsetY) / tileSize),
    };
  }

  isSolidWall(grid, x, y) {
    const tile = grid[y]?.[x];
    return tile === TILE_TYPES.WALL;
  }

  render(sim, timeSec) {
    this.resizeToDisplay();
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const { cols, rows } = sim.maze;

    // Deep coastal water backdrop with sunlit caustics
    const seaGrad = ctx.createLinearGradient(0, 0, W, H);
    seaGrad.addColorStop(0, '#143755');
    seaGrad.addColorStop(0.55, '#0f2942');
    seaGrad.addColorStop(1, '#091b2d');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(130, 214, 238, 0.08)';
    ctx.lineWidth = 1.5;
    for (let y = 14; y < H; y += 30) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 22) {
        const waveY = y + Math.sin(x * 0.02 + timeSec * 1.15 + y * 0.05) * 3;
        if (x === 0) ctx.moveTo(x, waveY);
        else ctx.lineTo(x, waveY);
      }
      ctx.stroke();
    }

    const pad = 20;
    const tileSize = Math.floor(Math.min((W - pad * 2) / cols, (H - pad * 2) / rows));
    const boardW = tileSize * cols;
    const boardH = tileSize * rows;
    const offsetX = Math.floor((W - boardW) / 2);
    const offsetY = Math.floor((H - boardH) / 2);
    this.layout = { tileSize, offsetX, offsetY };

    // Sunlit stone plinth drop shadow
    ctx.fillStyle = 'rgba(4, 11, 19, 0.52)';
    ctx.beginPath();
    ctx.roundRect(offsetX + 7, offsetY + 9, boardW, boardH, 10);
    ctx.fill();

    // Pass 1: Textured travertine flagstones, flood basins, currents & dead-end undertow cues
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const tile = sim.grid[y][x];
        if (tile === TILE_TYPES.WALL || tile === TILE_TYPES.BRITTLE_GLASS) continue;
        const px = offsetX + x * tileSize;
        const py = offsetY + y * tileSize;
        const isExplored = sim.explored.has(coordKey(x, y));

        ctx.fillStyle = this.textures.floorPattern ?? PALETTE.floorLight;
        ctx.fillRect(px, py, tileSize, tileSize);

        if ((x + y) % 2 === 1) {
          ctx.fillStyle = 'rgba(208, 192, 158, 0.24)';
          ctx.fillRect(px, py, tileSize, tileSize);
        }

        ctx.strokeStyle = 'rgba(180, 162, 128, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, tileSize - 1, tileSize - 1);

        // Diagonal SE cast shadow from North or West walls
        const wallN = this.isSolidWall(sim.grid, x, y - 1);
        const wallW = this.isSolidWall(sim.grid, x - 1, y);
        const shadowSize = Math.max(4, Math.round(tileSize * 0.2));
        if (wallN) {
          ctx.fillStyle = 'rgba(20, 38, 56, 0.19)';
          ctx.fillRect(px, py, tileSize, shadowSize);
        }
        if (wallW) {
          ctx.fillStyle = 'rgba(20, 38, 56, 0.12)';
          ctx.fillRect(px, py, Math.max(3, Math.round(shadowSize * 0.7)), tileSize);
        }

        if (tile === TILE_TYPES.FLOOD_BASIN) {
          this.drawFloodBasin(ctx, px, py, tileSize, sim.isFloodedHighTide(), timeSec);
        }

        if (
          tile === TILE_TYPES.CURRENT_N ||
          tile === TILE_TYPES.CURRENT_E ||
          tile === TILE_TYPES.CURRENT_S ||
          tile === TILE_TYPES.CURRENT_W
        ) {
          this.drawCurrentTile(ctx, px, py, tileSize, tile, timeSec);
        }

        // Dead-end undertow proximity floor warning
        const deadDepth = sim.deadEndDepths[y]?.[x] ?? 0;
        if (deadDepth > 0 && deadDepth <= 2 && isExplored) {
          this.drawDeadEndUndertow(ctx, px, py, tileSize, deadDepth, timeSec, x, y);
        }

        if (!isExplored && !sim.finished) {
          ctx.fillStyle = 'rgba(18, 44, 70, 0.28)';
          ctx.fillRect(px, py, tileSize, tileSize);
        }
      }
    }

    // Pass 2: Breadcrumb trail & Warden vision cones
    this.drawFloorTrail(ctx, sim, tileSize, offsetX, offsetY);
    this.drawWardenVisionCones(ctx, sim, tileSize, offsetX, offsetY, timeSec);

    // Pass 3: Sluice gates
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

    // Pass 4: Connected seamless 2.5D sandstone masonry walls & faceted sea-glass walls
    const bevel = Math.max(4, Math.round(tileSize * 0.18));
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const tile = sim.grid[y][x];
        const px = offsetX + x * tileSize;
        const py = offsetY + y * tileSize;
        if (tile === TILE_TYPES.WALL) {
          this.drawConnectedSandstoneWall(ctx, px, py, tileSize, bevel, sim.grid, x, y);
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

    // Pass 6: Ripples, Prism Ping wave, Clockwork Wardens, Explorer, Particles
    this.drawRipples(ctx, sim.ripples, tileSize, offsetX, offsetY);
    this.drawActivePing(ctx, sim.activePing, tileSize, offsetX, offsetY, timeSec);
    this.drawWardens(ctx, sim.wardens, tileSize, offsetX, offsetY, timeSec);
    this.drawPlayer(ctx, sim, tileSize, offsetX, offsetY, timeSec);
    this.drawParticles(ctx, sim.particles, tileSize, offsetX, offsetY);
  }

  drawConnectedSandstoneWall(ctx, px, py, s, bevel, grid, x, y) {
    const hasN = this.isSolidWall(grid, x, y - 1);
    const hasS = this.isSolidWall(grid, x, y + 1);
    const hasW = this.isSolidWall(grid, x - 1, y);
    const hasE = this.isSolidWall(grid, x + 1, y);

    // Base textured limestone cap across entire cell
    ctx.fillStyle = this.textures.stonePattern ?? PALETTE.wallTop;
    ctx.fillRect(px, py, s, s);

    // Sculpted extruded south face only when southern cell is open corridor
    if (!hasS) {
      ctx.fillStyle = PALETTE.wallFace;
      ctx.fillRect(px, py + s - bevel, s, bevel);
      ctx.fillStyle = PALETTE.wallBevelDark;
      ctx.fillRect(px, py + s - 2, s, 2);
    }

    // Sunlit top & west edge highlights only on exposed corridor borders
    ctx.fillStyle = PALETTE.wallHighlight;
    if (!hasN) {
      ctx.fillRect(px, py, s, Math.max(2, Math.round(bevel * 0.38)));
    }
    if (!hasW) {
      ctx.fillRect(px, py, Math.max(2, Math.round(bevel * 0.3)), hasS ? s : s - bevel);
    }

    // Crisp architectural ink outlines only on exposed wall borders
    ctx.fillStyle = PALETTE.wallOutline;
    if (!hasN) ctx.fillRect(px, py, s, 1.5);
    if (!hasS) ctx.fillRect(px, py + s - 1.5, s, 1.5);
    if (!hasW) ctx.fillRect(px, py, 1.5, s);
    if (!hasE) ctx.fillRect(px + s - 1.5, py, 1.5, s);

    // Subtle decorative brass/moss corner rivet on isolated or corner pillars
    if (!hasN && !hasW && (x + y) % 3 === 0) {
      ctx.fillStyle = 'rgba(130, 152, 108, 0.55)';
      ctx.fillRect(px + 3, py + 3, 4, 4);
    }
  }

  drawBrittleGlassWall(ctx, px, py, s, timeSec) {
    const glow = 0.55 + 0.25 * Math.sin(timeSec * 3.8);
    ctx.fillStyle = '#0e4f5e';
    ctx.fillRect(px, py, s, s);

    const glassGrad = ctx.createLinearGradient(px, py, px + s, py + s);
    glassGrad.addColorStop(0, '#7ff6ff');
    glassGrad.addColorStop(0.5, PALETTE.brittleGlass);
    glassGrad.addColorStop(1, '#0f8699');
    ctx.fillStyle = glassGrad;
    ctx.fillRect(px + 2, py + 2, s - 4, s - 4);

    // Faceted crystal specular sheen & fault cracks
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.beginPath();
    ctx.moveTo(px + 3, py + 3);
    ctx.lineTo(px + s * 0.7, py + 3);
    ctx.lineTo(px + 3, py + s * 0.6);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(235, 254, 255, ${glow + 0.25})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + s * 0.18, py + s * 0.2);
    ctx.lineTo(px + s * 0.52, py + s * 0.48);
    ctx.lineTo(px + s * 0.82, py + s * 0.26);
    ctx.moveTo(px + s * 0.52, py + s * 0.48);
    ctx.lineTo(px + s * 0.34, py + s * 0.84);
    ctx.moveTo(px + s * 0.52, py + s * 0.48);
    ctx.lineTo(px + s * 0.78, py + s * 0.78);
    ctx.stroke();

    ctx.strokeStyle = '#0a3d4a';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 1, py + 1, s - 2, s - 2);
  }

  drawSluiceGate(ctx, px, py, s, isCoral, open, timeSec) {
    const accent = isCoral ? PALETTE.coral : PALETTE.cobalt;
    const accentDark = isCoral ? '#9c371e' : '#1b4fa8';
    const cx = px + s / 2;
    const cy = py + s / 2;

    if (open) {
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
      ctx.fillStyle = '#223242';
      ctx.fillRect(px + 2, py + 2, s - 4, s - 4);
      ctx.strokeStyle = accentDark;
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, s - 4, s - 4);

      ctx.fillStyle = accent;
      const barH = Math.max(7, Math.round(s * 0.26));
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
      const ripple = 0.82 + 0.12 * Math.sin(timeSec * 3.5 + px * 0.1);
      ctx.fillStyle = `rgba(34, 158, 184, ${ripple})`;
      ctx.fillRect(px + 2, py + 2, s - 4, s - 4);
      ctx.strokeStyle = 'rgba(225, 252, 255, 0.85)';
      ctx.lineWidth = 1.6;
      const shift = Math.sin(timeSec * 2.8 + py * 0.08) * 2;
      ctx.beginPath();
      ctx.moveTo(px + s * 0.18, py + s * 0.36 + shift);
      ctx.quadraticCurveTo(px + s * 0.35, py + s * 0.26 + shift, px + s * 0.5, py + s * 0.36 + shift);
      ctx.quadraticCurveTo(px + s * 0.65, py + s * 0.46 + shift, px + s * 0.82, py + s * 0.36 + shift);
      ctx.moveTo(px + s * 0.22, py + s * 0.66 - shift);
      ctx.quadraticCurveTo(px + s * 0.38, py + s * 0.56 - shift, px + s * 0.54, py + s * 0.66 - shift);
      ctx.quadraticCurveTo(px + s * 0.68, py + s * 0.76 - shift, px + s * 0.82, py + s * 0.66 - shift);
      ctx.stroke();
    } else {
      ctx.fillStyle = PALETTE.floodDry;
      ctx.fillRect(px + 3, py + 3, s - 6, s - 6);
      ctx.strokeStyle = '#7ea8ad';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(px + 4, py + 4, s - 8, s - 8);
    }
  }

  drawDeadEndUndertow(ctx, px, py, s, deadDepth, timeSec, x, y) {
    const pulse = 0.15 + 0.1 * Math.sin(timeSec * 4.5 + x + y);
    ctx.fillStyle =
      deadDepth === 1
        ? `rgba(231, 111, 81, ${pulse + 0.08})`
        : `rgba(244, 185, 66, ${pulse})`;
    ctx.fillRect(px + 2, py + 2, s - 4, s - 4);

    if (deadDepth === 1) {
      ctx.strokeStyle = 'rgba(217, 78, 52, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px + s / 2, py + s / 2, s * 0.26, 0, Math.PI * 2);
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
        ? 'rgba(217, 84, 60, 0.5)'
        : 'rgba(28, 124, 140, 0.42)';
      ctx.beginPath();
      ctx.moveTo(ox + (seg.from.x + 0.5) * s, oy + (seg.from.y + 0.5) * s);
      ctx.lineTo(ox + (seg.to.x + 0.5) * s, oy + (seg.to.y + 0.5) * s);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawWardenVisionCones(ctx, sim, s, ox, oy, timeSec) {
    if (!sim.wardens) return;
    for (const w of sim.wardens) {
      if (w.stunTimer > 0) continue;
      for (let i = 0; i < w.visionTiles.length; i++) {
        const vt = w.visionTiles[i];
        const falloff = Math.max(0.08, 0.28 - i * 0.055) + 0.04 * Math.sin(timeSec * 5);
        ctx.fillStyle = `rgba(235, 76, 56, ${falloff})`;
        ctx.fillRect(ox + vt.x * s + 2, oy + vt.y * s + 2, s - 4, s - 4);
      }
    }
  }

  drawWardens(ctx, wardens, s, ox, oy, timeSec) {
    if (!wardens) return;
    for (const w of wardens) {
      const cx = ox + (w.visualX + 0.5) * s;
      const cy = oy + (w.visualY + 0.5) * s;
      const r = s * 0.32;

      ctx.fillStyle = 'rgba(20, 14, 14, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.72, r * 0.85, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();

      // Clockwork brass automaton body
      ctx.fillStyle = w.stunTimer > 0 ? '#7c8a96' : PALETTE.wardenBrass;
      ctx.strokeStyle = '#243444';
      ctx.lineWidth = Math.max(2, s * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner gear ring
      ctx.strokeStyle = '#ffe19c';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2);
      ctx.stroke();

      // Glowing crimson patrol eye oriented toward travel direction
      const ex = cx + w.dir.dx * r * 0.45;
      const ey = cy + w.dir.dy * r * 0.45;
      ctx.fillStyle = w.stunTimer > 0 ? '#c8d0d8' : PALETTE.wardenEye;
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.28 + Math.sin(timeSec * 7) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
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

    const aura = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.56);
    aura.addColorStop(0, 'rgba(255, 224, 115, 0.88)');
    aura.addColorStop(1, 'rgba(244, 185, 66, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.56, 0, Math.PI * 2);
    ctx.fill();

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

    const auraRadius = unlocked ? s * 1.05 : s * 0.68;
    const aura = ctx.createRadialGradient(cx, cy, 2, cx, cy, auraRadius);
    aura.addColorStop(0, unlocked ? 'rgba(255, 232, 138, 0.9)' : 'rgba(244, 185, 66, 0.44)');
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
        const beamGrad = ctx.createLinearGradient(0, 0, s * 2.25, 0);
        beamGrad.addColorStop(0, 'rgba(255, 232, 140, 0.82)');
        beamGrad.addColorStop(1, 'rgba(255, 232, 140, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(s * 2.25, -s * 0.54);
        ctx.lineTo(s * 2.25, s * 0.54);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    ctx.fillStyle = unlocked ? PALETTE.gold : '#d7a84f';
    ctx.strokeStyle = PALETTE.wallOutline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = unlocked ? PALETTE.lighthouseRed : '#a64d3b';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = unlocked ? '#fff9d6' : '#ffe3a3';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.14 + (unlocked ? Math.sin(timeSec * 5) * 1.5 : 0), 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = unlocked ? '#fff9d6' : '#f7d07a';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i + (unlocked ? timeSec * 0.8 : 0);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * s * 0.34, cy + Math.sin(a) * s * 0.34);
      ctx.lineTo(cx + Math.cos(a) * s * 0.5, cy + Math.sin(a) * s * 0.5);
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
      ctx.arc(cx, cy, s * (0.25 + progress * 0.78), 0, Math.PI * 2);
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

    if (ping.guidePath && ping.guidePath.length > 1) {
      const fade = Math.min(1, ping.timer / 1.2);
      ctx.save();
      ctx.strokeStyle = `rgba(29, 200, 219, ${0.86 * fade})`;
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
    const r = s * 0.32;

    // Soft explorer shadow
    ctx.fillStyle = 'rgba(13, 28, 44, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.72, r * 0.85, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Navigator sea-glass halo
    const halo = ctx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r * 1.45);
    halo.addColorStop(0, 'rgba(83, 243, 255, 0.32)');
    halo.addColorStop(1, 'rgba(83, 243, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Deep navy cloak & brass collar
    ctx.fillStyle = PALETTE.playerNavy;
    ctx.strokeStyle = PALETTE.playerTrim;
    ctx.lineWidth = Math.max(2.2, s * 0.085);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Directional sea-glass lantern orb
    const fx = sim.facing.dx * r * 0.54;
    const fy = sim.facing.dy * r * 0.54;
    ctx.fillStyle = '#62f5ff';
    ctx.beginPath();
    ctx.arc(cx + fx, cy + fy, r * 0.33 + Math.sin(timeSec * 5) * 0.4, 0, Math.PI * 2);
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
