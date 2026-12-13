/**
 * Procedural offscreen CanvasPattern textures for sunlit limestone walls,
 * travertine mosaic floors, and antique nautical parchment. Zero network requests.
 */
export function createProceduralTextures(ctx) {
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 64;
  stoneCanvas.height = 64;
  const sctx = stoneCanvas.getContext('2d');
  sctx.fillStyle = '#efe3c8';
  sctx.fillRect(0, 0, 64, 64);

  // Subtle ashlar masonry grain & travertine pores
  sctx.fillStyle = 'rgba(182, 158, 118, 0.16)';
  for (let y = 0; y < 64; y += 16) {
    sctx.fillRect(0, y, 64, 1);
    const offset = (y / 16) % 2 === 0 ? 0 : 16;
    sctx.fillRect((offset + 28) % 64, y, 1, 16);
  }
  sctx.fillStyle = 'rgba(255, 250, 236, 0.25)';
  for (let i = 0; i < 24; i++) {
    const px = (i * 19 + 7) % 60;
    const py = (i * 29 + 3) % 60;
    sctx.fillRect(px, py, 2, 1);
  }

  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 48;
  floorCanvas.height = 48;
  const fctx = floorCanvas.getContext('2d');
  fctx.fillStyle = '#f5efe1';
  fctx.fillRect(0, 0, 48, 48);
  fctx.fillStyle = 'rgba(205, 189, 156, 0.18)';
  for (let i = 0; i < 18; i++) {
    const px = (i * 13 + 5) % 44;
    const py = (i * 23 + 11) % 44;
    fctx.fillRect(px, py, 2, 2);
  }

  const parchmentCanvas = document.createElement('canvas');
  parchmentCanvas.width = 64;
  parchmentCanvas.height = 64;
  const pctx = parchmentCanvas.getContext('2d');
  pctx.fillStyle = '#f5ebd4';
  pctx.fillRect(0, 0, 64, 64);
  pctx.fillStyle = 'rgba(176, 150, 108, 0.1)';
  for (let i = 0; i < 32; i++) {
    const px = (i * 17 + 9) % 62;
    const py = (i * 31 + 5) % 62;
    pctx.fillRect(px, py, 3, 1);
  }

  return {
    stonePattern: ctx.createPattern(stoneCanvas, 'repeat'),
    floorPattern: ctx.createPattern(floorCanvas, 'repeat'),
    parchmentPattern: ctx.createPattern(parchmentCanvas, 'repeat'),
  };
}
