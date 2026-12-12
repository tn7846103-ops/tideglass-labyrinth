import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/**
 * Recursively copies plain directories and files in sorted name order,
 * assigning world-readable permissions (0o755 dirs, 0o644 files).
 */
function copySortedTree(sourceDir: string, targetDir: string): void {
  mkdirSync(targetDir, { recursive: true, mode: 0o755 });
  chmodSync(targetDir, 0o755);

  const entries = readdirSync(sourceDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = join(sourceDir, entry.name);
    const dstPath = join(targetDir, entry.name);
    const stats = lstatSync(srcPath);

    if (stats.isDirectory()) {
      copySortedTree(srcPath, dstPath);
    } else if (stats.isFile()) {
      writeFileSync(dstPath, readFileSync(srcPath), { mode: 0o644 });
      chmodSync(dstPath, 0o644);
    }
  }
}

/**
 * Stages game/, screenshots/, and deterministic dossier.json into OUTPUT_DIR.
 */
function stageEntry(): void {
  if (!existsSync(OUTPUT_DIR)) {
    mkdirSync(OUTPUT_DIR, { recursive: true, mode: 0o755 });
  }

  const outGame = join(OUTPUT_DIR, 'game');
  const outShots = join(OUTPUT_DIR, 'screenshots');

  if (existsSync(outGame)) rmSync(outGame, { recursive: true, force: true });
  if (existsSync(outShots)) rmSync(outShots, { recursive: true, force: true });

  const srcGame = join(ROOT_DIR, 'game');
  if (!existsSync(srcGame)) {
    throw new Error(`Missing game directory at ${srcGame}`);
  }
  copySortedTree(srcGame, outGame);

  const srcShots = join(ROOT_DIR, 'screenshots');
  if (existsSync(srcShots)) {
    copySortedTree(srcShots, outShots);
  } else {
    mkdirSync(outShots, { recursive: true, mode: 0o755 });
    chmodSync(outShots, 0o755);
  }

  try {
    const dossierJson = buildDossier(OUTPUT_DIR, GATE_CAPS);
    const dossierPath = join(OUTPUT_DIR, 'dossier.json');
    writeFileSync(dossierPath, dossierJson, { mode: 0o644 });
    chmodSync(dossierPath, 0o644);
  } catch (error) {
    if (error instanceof DossierError) {
      console.error(`main.ts: buildDossier failed: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

stageEntry();
