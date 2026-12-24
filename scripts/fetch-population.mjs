// Downloads the population tiles into public/pop. They are too large for the Git history.
// Usage: pnpm setup:data [local archive]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ARCHIVE_URL =
  'https://github.com/CodeBrauer/manhunt-zonenplaner/releases/download/population-2025/population-2025.tar';
const SHA256 = 'b44ebcd231ea3d7fc21ea7b9cbccc0e2122ad2d2a8c33d09e8e14217441c35a0';
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TARGET = join(PUBLIC, 'pop');

async function download() {
  console.log('Downloading population tiles (about 80 MB) …');
  const response = await fetch(ARCHIVE_URL);
  if (!response.ok) throw new Error(`Download failed with ${response.status}: ${ARCHIVE_URL}`);
  return Buffer.from(await response.arrayBuffer());
}

async function install(archive) {
  const checksum = createHash('sha256').update(archive).digest('hex');
  if (checksum !== SHA256) throw new Error(`Unexpected checksum ${checksum}`);
  // Unpack next to the target first, so an interrupted run leaves no half-filled folder behind.
  const temporary = await mkdtemp(join(PUBLIC, '.pop-'));
  try {
    await writeFile(join(temporary, 'population.tar'), archive);
    execFileSync('tar', ['-xf', 'population.tar'], { cwd: temporary });
    await rename(join(temporary, 'pop'), TARGET);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

if (existsSync(TARGET)) {
  console.log('public/pop already exists. Delete it to download the tiles again.');
} else {
  const localArchive = process.argv[2];
  await install(localArchive ? await readFile(localArchive) : await download());
  console.log('Population tiles are ready in public/pop.');
}
