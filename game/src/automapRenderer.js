import { PALETTE, TILE_TYPES } from './config.js';
import { coordKey } from './mazeGenerator.js';
import { createProceduralTextures } from './textures.js';

/**
 * Renders the Cartographer's Nautical Automap with textured parchment,
 * rhumb lines, ornate 8-point brass Compass Rose, Warden radar blips,
 * live exploration ink trails, and golden victory route ribbon.
 */
export class AutomapRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.textures = createProceduralTextures(this.ctx);
  }

  render(sim, timeSec) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const { cols, rows } = sim.maze;

    ctx.fillStyle = this.textures.parchmentPattern ?? PALETTE.parchment;
    ctx.fillRect(0, 0, W, H);

    // Subtle lat/long nautical graticule
    ctx.strokeStyle = PALETTE.parchmentGrid;
    ctx.lineWidth = 1;
    for (let x = 24; x < W; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 24; y < H; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    const pad = 12;
    const cell = Math.floor(Math.min((W - pad * 2) / cols, (H - pad * 2) / rows));
    const mapW = cell * cols;
    const mapH = cell * rows;
    const ox = Math.floor((W - mapW) / 2);
    const oy = Math.floor((H - mapH) / 2);

    // Uncharted ocean indigo fog
    ctx.fillStyle = PALETTE.fogChart;
    ctx.fillRect(ox, oy, mapW, mapH);

    // Diagonal compass rhumb lines in fog
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + mapW, oy + mapH);
    ctx.moveTo(ox + mapW, oy);
    ctx.lineTo(ox, oy + mapH);
    ctx.stroke();

    // Charted tiles
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const key = coordKey(x, y);
        const px = ox + x * cell;
        const py = oy + y * cell;

        if (!sim.explored.has(key)) {
          if ((x + y) % 2 === 0) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
            ctx.fillRect(px, py, cell, cell);
          }
          continue;
        }

        const tile = sim.grid[y][x];
        if (tile === TILE_TYPES.WALL) {
          ctx.fillStyle = '#474239';
          ctx.fillRect(px, py, cell, cell);
        } else if (tile === TILE_TYPES.BRITTLE_GLASS) {
          ctx.fillStyle = PALETTE.brittleGlass;
          ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
        } else if (tile === TILE_TYPES.SLUICE_CORAL) {
          ctx.fillStyle = sim.coralOpen ? '#f7d8ce' : PALETTE.coral;
          ctx.fillRect(px, py, cell, cell);
        } else if (tile === TILE_TYPES.SLUICE_COBALT) {
          ctx.fillStyle = !sim.coralOpen ? '#d6e7ff' : PALETTE.cobalt;
          ctx.fillRect(px, py, cell, cell);
        } else if (tile === TILE_TYPES.FLOOD_BASIN) {
          ctx.fillStyle = sim.isFloodedHighTide() ? '#5fb8c7' : '#d5e4e2';
          ctx.fillRect(px, py, cell, cell);
        } else {
          ctx.fillStyle = PALETTE.parchment;
          ctx.fillRect(px, py, cell, cell);
        }

        if (sim.flaggedDeadEnds.has(key)) {
          ctx.strokeStyle = PALETTE.coral;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(px + cell * 0.28, py + cell * 0.28);
          ctx.lineTo(px + cell * 0.72, py + cell * 0.72);
          ctx.moveTo(px + cell * 0.72, py + cell * 0.28);
          ctx.lineTo(px + cell * 0.28, py + cell * 0.72);
          ctx.stroke();
        }
      }
    }

    // Golden victory optimal route ribbon
    if (sim.finished && sim.maze.optimalPath.length > 1) {
      ctx.strokeStyle = 'rgba(244, 185, 66, 0.9)';
      ctx.lineWidth = Math.max(2.5, cell * 0.36);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      sim.maze.optimalPath.forEach((pt, idx) => {
        const cx = ox + (pt.x + 0.5) * cell;
        const cy = oy + (pt.y + 0.5) * cell;
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
    }

    // Ink trail segments
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.5, cell * 0.21);
    for (const seg of sim.trailSegments) {
      ctx.strokeStyle = seg.backtrack ? PALETTE.trailBacktrack : PALETTE.trailForward;
      ctx.beginPath();
      ctx.moveTo(ox + (seg.from.x + 0.5) * cell, oy + (seg.from.y + 0.5) * cell);
      ctx.lineTo(ox + (seg.to.x + 0.5) * cell, oy + (seg.to.y + 0.5) * cell);
      ctx.stroke();
    }

    // Active Prism Ping sonar ring
    if (sim.activePing) {
      const progress = 1 - sim.activePing.timer / sim.activePing.maxTimer;
      if (progress < 0.6) {
        const r = (progress / 0.6) * sim.activePing.radius * cell;
        ctx.strokeStyle = `rgba(29, 200, 219, ${1 - progress / 0.6})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(
          ox + (sim.activePing.x + 0.5) * cell,
          oy + (sim.activePing.y + 0.5) * cell,
          r,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      }
    }

    // Sun-Seal Key markers
    for (const k of sim.maze.keys) {
      if (k.collected) continue;
      const keyCoord = coordKey(k.x, k.y);
      if (!sim.explored.has(keyCoord) && !sim.activePing) continue;
      const kx = ox + (k.x + 0.5) * cell;
      const ky = oy + (k.y + 0.5) * cell;
      ctx.fillStyle = '#ff9f1c';
      ctx.strokeStyle = '#1c2e3f';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(kx, ky, Math.max(3, cell * 0.34), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Patrolling Clockwork Warden radar blips
    if (sim.wardens) {
      for (const w of sim.wardens) {
        const wx = ox + (w.visualX + 0.5) * cell;
        const wy = oy + (w.visualY + 0.5) * cell;
        ctx.fillStyle = PALETTE.wardenEye;
        ctx.strokeStyle = '#fff5e6';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(wx, wy, Math.max(3, cell * 0.3), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Lighthouse Exit Spire beacon
    const ex = ox + (sim.maze.exit.x + 0.5) * cell;
    const ey = oy + (sim.maze.exit.y + 0.5) * cell;
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 4.2);
    ctx.fillStyle = `rgba(244, 185, 66, ${0.38 * pulse})`;
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(5, cell * 0.68), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = sim.isExitUnlocked() ? PALETTE.gold : '#e09f3e';
    ctx.strokeStyle = '#1c2e3f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(3.5, cell * 0.38), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Explorer position pin
    const px = ox + (sim.visualPos.x + 0.5) * cell;
    const py = oy + (sim.visualPos.y + 0.5) * cell;
    ctx.fillStyle = '#1c2e3f';
    ctx.strokeStyle = '#62f5ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(3.5, cell * 0.38), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#7e663d';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ox - 0.5, oy - 0.5, mapW + 1, mapH + 1);

    // Ornate 8-point brass Compass Rose in parchment margin when room exists
    if (ox >= 34) {
      this.drawCompassRose(ctx, Math.floor(ox * 0.5), oy + 22);
    }
  }

  drawCompassRose(ctx, rx, ry) {
    ctx.save();
    ctx.translate(rx, ry);
    ctx.strokeStyle = '#7e663d';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#b98932';
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(3, 0);
      ctx.lineTo(-3, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
