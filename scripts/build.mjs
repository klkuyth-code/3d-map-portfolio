import {
  access, cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile,
} from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderGallery } from './render-gallery.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const mapsRoot = join(root, 'maps');
const siteRoot = join(root, 'site');
const output = join(root, 'dist');
const validSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const validImage = /^[a-z0-9-]+\.(?:png|jpe?g|webp)$/i;
const npm = process.env.npm_execpath;

async function readMaps() {
  const projects = [];
  for (const entry of await readdir(mapsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    if (!validSlug.test(entry.name)) throw Error('Invalid map directory: ' + entry.name);
    const projectDir = join(mapsRoot, entry.name);
    const map = JSON.parse(await readFile(join(projectDir, 'map.json'), 'utf8'));
    const namedFields = ['title', 'name', 'summary', 'added', 'cover'];
    if (namedFields.some((key) => typeof map[key] !== 'string' || !map[key].trim())
      || !/^\d{4}-\d{2}-\d{2}$/.test(map.added)
      || !Array.isArray(map.views) || map.views.length === 0) {
      throw Error('Incomplete map.json for ' + entry.name);
    }
    if (map.views.some((view) => !view || typeof view.label !== 'string' || !view.label.trim()
      || typeof view.alt !== 'string' || typeof view.file !== 'string')) {
      throw Error('Each map view needs a label, alt, and file in ' + entry.name);
    }
    const images = [...new Set([map.cover, ...map.views.map((view) => view.file)])];
    if (images.some((name) => !validImage.test(name))) {
      throw Error('Images must be local PNG, JPG, or WebP filenames in ' + entry.name);
    }
    await Promise.all(images.map((name) => access(join(projectDir, 'images', name))));
    projects.push({ ...map, id: entry.name, images, projectDir });
  }
  if (!projects.length) throw Error('Place a map directory with map.json under maps/.');
  return projects.sort((a, b) => a.added.localeCompare(b.added) || a.id.localeCompare(b.id));
}

async function buildMap(map, stage) {
  const result = spawnSync(process.execPath, [npm, '--workspace', './maps/' + map.id, 'run', 'build'], {
    cwd: root, stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error('Map build failed: ' + map.id);

  const mapBuild = join(map.projectDir, 'dist');
  await access(join(mapBuild, 'index.html'));
  await cp(mapBuild, join(stage, 'play', map.id), { recursive: true });
  const imageOutput = join(stage, 'media', map.id);
  await mkdir(imageOutput, { recursive: true });
  await Promise.all(map.images.map((name) => cp(join(map.projectDir, 'images', name), join(imageOutput, name))));
}

async function publishLocally(next, backup) {
  let hasPrevious = false;
  try {
    await rename(output, backup);
    hasPrevious = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  try {
    await rename(next, output);
  } catch (error) {
    if (hasPrevious) await rename(backup, output);
    throw error;
  }
}

if (!npm) throw Error('Use npm run build.');
const projects = await readMaps();
const stageRoot = await mkdtemp(join(root, '.portfolio-build-'));
const next = join(stageRoot, 'site');
const backup = join(stageRoot, 'previous');
try {
  await cp(siteRoot, next, { recursive: true });
  for (const map of projects) await buildMap(map, next);
  const template = await readFile(join(siteRoot, 'index.html'), 'utf8');
  await writeFile(join(next, 'index.html'), renderGallery(template, projects), 'utf8');
  await cp(join(root, 'LICENSE'), join(next, 'LICENSE.txt'));
  await publishLocally(next, backup);
  console.log('Built ' + projects.length + ' map(s) in dist/.');
} catch (error) {
  console.error(error.message);
  console.error('Build workspace: ' + stageRoot);
  process.exitCode = 1;
}
if (!process.exitCode) await rm(stageRoot, { recursive: true, force: true });
