// Karang Bayu GP hand-in program (Node 22, standard library only).
// Copies this repository's game/ and screenshots/ into the output
// directory and writes dossier.json with the vendored make.fun game
// library. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// The program runs twice in grading and both runs must write identical
// bytes: it reads only files beside itself and writes no timestamps or
// random values.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function isDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function listFiles(path: string): string[] {
  try {
    return readdirSync(path, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

// The staged scenes in shots.json are the contract for screenshot
// names: every staged scene needs its file and every file needs its
// scene, so a renamed or stray screenshot is named here instead of
// silently shipping the wrong cover.
function stagedShotNames(): string[] {
  try {
    const parsed = JSON.parse(readFileSync(join(repoDir, 'shots.json'), 'utf8')) as Array<{ name?: string }>;
    return parsed.map((entry) => entry.name).filter((name): name is string => typeof name === 'string');
  } catch {
    return [];
  }
}

function screenshotNameProblems(out: string): string[] {
  const staged = stagedShotNames();
  if (staged.length === 0) return [];
  const present = listFiles(join(out, 'screenshots'));
  const problems: string[] = [];
  for (const name of staged) {
    if (!present.includes(name)) problems.push(`screenshots/${name} is staged in shots.json but missing`);
  }
  for (const name of present) {
    if (!staged.includes(name)) problems.push(`screenshots/${name} is not staged in shots.json (staged: ${staged.join(', ')})`);
  }
  return problems;
}

// Count what the dossier would carry, so a refusal can state the size
// of the entry it refused, not just the reason.
function entryCounts(out: string): { gameFiles: number; gameBytes: number; screenshots: number } {
  let gameFiles = 0;
  let gameBytes = 0;
  const gameDir = join(out, 'game');
  if (isDirectory(gameDir)) {
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop() as string;
      let entries;
      try {
        entries = readdirSync(rel === '' ? gameDir : join(gameDir, rel), { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const stat = lstatSync(join(gameDir, path));
        if (stat.isDirectory()) stack.push(path);
        else if (stat.isFile()) {
          gameFiles += 1;
          gameBytes += stat.size;
        }
      }
    }
  }
  return { gameFiles, gameBytes, screenshots: listFiles(join(out, 'screenshots')).length };
}

function refusalReport(out: string, headline: string, problems: string[]): string {
  const counts = entryCounts(out);
  const lines = problems.map((line) => `  ${line}`);
  return [
    `main.ts: no dossier.json written: ${headline}`,
    ...lines,
    `  entry holds ${counts.gameFiles} game files (${counts.gameBytes} bytes) and ${counts.screenshots} screenshots`,
  ].join('\n');
}

mkdirSync(outDir, { recursive: true });
cpSync(join(repoDir, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoDir, 'screenshots'))) {
  cpSync(join(repoDir, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

const nameProblems = screenshotNameProblems(outDir);
if (nameProblems.length > 0) {
  console.error(refusalReport(outDir, 'screenshot names do not match shots.json', nameProblems));
  process.exitCode = 1;
} else {
  try {
    writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(refusalReport(outDir, `buildDossier refuses this entry (${err.message})`, []));
    process.exitCode = 1;
  }
}
